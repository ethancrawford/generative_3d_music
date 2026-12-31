import debug from "debug"
import * as THREE from "three"
import { System } from "../core/system.js"
import { OSCEmitter } from "../components/osc_emitter.js"
import { Transform } from "../components/transform.js"
import { ThreeMesh } from "../components/three_mesh.js"
import { MODES } from "../../state_store.js"
import { getConfig } from "../../../config/default.js"

const log = debug("app:oscSystem")
log.log = console.log.bind(console)
log.enabled = false
const warn = debug("app:client-world")
warn.log = console.warn.bind(console)
const error = debug("app:oscSystem:error")

class OSCSystem extends System {
  constructor (world, eventBus, stateStore, metadataInterpreter = null) {
    super(world)
    this.messageCount = 0
    this.isConnected = false
    this.ws = null
    this.reconnectInterval = null
    this.reconnectDelay = 3000
    this.eventBus = eventBus
    this.stateStore = stateStore

    this.metadataInterpreter = metadataInterpreter

    log("[OSCSystem] Initializing...")
    this.initializeWebSocket()
    log("[OSCSystem] WebSocket initialization called")
  }

  static get requiredComponents () {
    return [OSCEmitter]
  }

  static get runOn () {
    return ["client", "server"]
  }

  setMetadataInterpreter (interpreter) {
    this.metadataInterpreter = interpreter
  }

  initializeWebSocket () {
    try {
      // Connect to the OSC bridge server
      const wsPort = getConfig("osc.bridge.websocketPort")
      const wsHost = getConfig("osc.bridge.host") ?? "localhost"
      this.ws = new WebSocket(`ws://${wsHost}:${wsPort}`)

      this.ws.onopen = () => {
        log("WebSocket connection opened")
        this.isConnected = true
        log("[OSCSystem] WebSocket connected")
        for (const entity of this.entities) {
          const emitterComp = entity.getComponent(OSCEmitter)

          if (emitterComp.enabled && !emitterComp.running) {
            emitterComp.running = true
          };
        }
        this.updateConnectionStatus()

        // Clear any reconnection attempts
        if (this.reconnectInterval) {
          clearInterval(this.reconnectInterval)
          this.reconnectInterval = null
        }
      }

      this.ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data)
          this.handleIncomingMessage(message)
        } catch (err) {
          error("Error parsing WebSocket message:", err)
        }
      }

      this.ws.onclose = () => {
        log("WebSocket connection closed")
        this.isConnected = false
        this.updateConnectionStatus()
        // this.attemptReconnect();
        for (const entity of this.entities) {
          const emitterComp = entity.getComponent(OSCEmitter)

          if (emitterComp.enabled && emitterComp.running) {
            emitterComp.running = false
          };
        }
      }

      this.ws.onerror = (err) => {
        error("WebSocket error:", err)
        this.isConnected = false
        this.updateConnectionStatus()
      }
    } catch (err) {
      error("Failed to initialize WebSocket:", err)
      this.isConnected = false
      this.updateConnectionStatus()
      this.attemptReconnect()
    }
  }

  attemptReconnect () {
    if (this._isDisposed || this.reconnectInterval) {
      return
    }

    log(`Attempting to reconnect in ${this.reconnectDelay / 1000} seconds...`)

    this.registerTimer(
      setInterval(() => {
        if (!this.isConnected) {
          log("Attempting WebSocket reconnection...")
          this.initializeWebSocket()
        }
      }, this.reconnectDelay),
      "interval"
    )
  }

  handleIncomingMessage (message) {
    log("Received message from OSC bridge:", message)

    try {
      switch (message.type) {
        case "connection":
          log("Bridge connection confirmed:", message.status)
          break

        case "osc-message":
          this.handleOSCMessage(message)
          break

        case "pong":
          log("Bridge pong received")
          break

        default:
          log(`Unhandled message type: ${message.type}`, message)
      }
    } catch (err) {
      error("Error handling WebSocket message:", err)
    }
  }

  handleOSCMessage (message) {
    const { address, args } = message

    // Route to metadata interpreter for Musical Mode messages
    if (this.metadataInterpreter && this._isMusicalModeMessage(address)) {
      this.metadataInterpreter.processMessage({ address, args })
      return // Don't process as control command
    }

    try {
      switch (address) {
        case "/objects/single/create":
          this.handleCreateObject(args)
          break

        case "/objects/single/remove":
          this.handleRemoveObject(args)
          break

        case "/objects/all/remove":
          this.handleRemoveAll()
          break

        case "/cameras/single/set":
          this.handleSetCamera(args)
          break

        case "/mode/set":
          this.handleSetMode(args)
          break

        default:
          log(`Unhandled OSC message: ${address}`, args)
      }
    } catch (err) {
      error("Error handling OSC message:", err)
    }
  }

  _isMusicalModeMessage (address) {
    return address.startsWith("/macro/") ||
           address.startsWith("/meso/") ||
           address.startsWith("/micro/")
  }

  handleCreateObject (args) {
    // Expected args: [type, x, y, z]
    if (args.length >= 4) {
      const type = args[0]
      const position = new THREE.Vector3(args[1], args[2], args[3])
      this.eventBus.emit("objects:placement:osc", { type, args: { position } })
    }
  }

  handleRemoveObject (args) {
    // Expected args: [id]
    if (args.length >= 1) {
      const id = args[0]
      this.eventBus.emit("objects:single:remove", { id })
    }
  }

  handleRemoveAll () {
  }

  handleSetMode (args) {
    // Expected args: [mode] where mode is 'musician' or 'artist' (string)
    // Legacy values 'user' and 'generative' are also accepted.
    if (args.length >= 1) {
      const modeString = args[0]
      let modeValue

      if (modeString === "musician" || modeString === "generative") {
        modeValue = MODES.MUSICIAN
      } else if (modeString === "artist" || modeString === "user") {
        modeValue = MODES.ARTIST
      } else {
        warn(`[OSCSystem] Invalid mode: ${modeString}. Must be 'musician' or 'artist'`)
        return
      }

      // Update via StateStore
      this.stateStore.setState({ mode: modeValue })
      log(`[OSCSystem] Mode changed to: ${modeString} (${modeValue})`)
    }
  }

  handleSetCamera (args) {
    const viewCollection = args[0]
    const viewId = args[1]
    this.eventBus.emit("view:single:set", { viewCollection, viewId })
  }

  update (deltaTime) {
    const now = Date.now()

    for (const entity of this.entities) {
      const emitter = entity.getComponent(OSCEmitter)

      if (!(emitter.enabled && emitter.running)) {
        continue
      }

      if (emitter.loop && now - emitter.lastEmit >= emitter.interval) {
        this.sendOSCMessage(entity, emitter)
        emitter.lastEmit = now
      }
    }
  }

  sendOSCMessage (entity, emitter) {
    if (!this.isConnected || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      warn("WebSocket not connected, cannot send message")
      return false
    }

<<<<<<< Updated upstream
    const transform = entity.getComponent(Transform);
    const objectType = this._describeObject(entity.getComponent(ThreeMesh)?.mesh);
=======
    const transform = entity.getComponent(Transform)
    const meshComponent = entity.getComponent(ThreeMesh)
    let primitiveType
    if (meshComponent && meshComponent.mesh) {
      primitiveType = meshComponent.mesh.geometry.type
    }
>>>>>>> Stashed changes
    const message = {
      type: "osc-send",
      address: emitter.address,
      args: [
<<<<<<< Updated upstream
        { type: 'i', value: entity.id },
        { type: 'f', value: transform ? transform.position.x : 0 },
        { type: 'f', value: transform ? transform.position.y : 0 },
        { type: 'f', value: transform ? transform.position.z : 0 },
        { type: 's', value: objectType },
=======
        { type: "i", value: entity.id },
        { type: "f", value: transform ? transform.position.x : 0 },
        { type: "f", value: transform ? transform.position.y : 0 },
        { type: "f", value: transform ? transform.position.z : 0 },
        { type: "s", value: primitiveType || "unknown" },
>>>>>>> Stashed changes
        ...Object.entries(emitter.params).map(([key, value]) => ({
          type: typeof value === "number" ? "f" : "s",
          value
        }))
      ]
    }

    try {
      this.ws.send(JSON.stringify(message))
      this.messageCount++
      this.eventBus.emit("osc:messages:count:changed", this.messageCount)

      log(`Sent OSC message to ${emitter.address}:`, message.args)
      return true
    } catch (err) {
      error("Error sending OSC message:", err)
      return false
    }
  }

  /**
   * The `type` reported for an object: its geometry type for a primitive, or
   * 'Model' for a loaded model. A model's root is a group with no geometry of
   * its own, and until it loads the entity shows a stand-in primitive.
   * @param {THREE.Object3D|null} [object]
   * @returns {string}
   */
  _describeObject(object) {
    if (!object) return 'unknown';
    if (object.userData.isPlaceholder || !object.geometry) return 'Model';
    return object.geometry.type;
  }

  triggerOnce(entity) {
    const emitter = entity.getComponent(OSCEmitter);
    if (emitter && emitter.enabled) {
      this.sendOSCMessage(entity, emitter)
    }
  }

  updateConnectionStatus () {
    if (!this.eventBus || this._isDisposed) {
      return
    }
    this.eventBus.emit("osc:status:changed", { connected: this.isConnected })
  }

  getMessageCount () {
    return this.messageCount
  }

  isOSCConnected () {
    return this.isConnected
  }

  getMetadataStats () {
    return this.metadataInterpreter ? this.metadataInterpreter.getStats() : null
  }

  ping () {
    if (this.isConnected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: "ping",
        timestamp: Date.now()
      }))
    }
  }

  dispose () {
    if (this._isDisposed) {
      return
    }

    if (this.ws) {
      this.ws.onopen = null
      this.ws.onmessage = null
      this.ws.onclose = null
      this.ws.onerror = null

      try {
        this.ws.close()
      } catch (err) {
        console.error("Error closing WebSocket:", err)
      }
      this.ws = null
    }
    this.eventBus = null
    super.dispose()
  }
}

export { OSCSystem }
