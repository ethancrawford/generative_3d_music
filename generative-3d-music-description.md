## Generative 3d music project description



* There are a collection of basic 3D primitives that can be placed on the screen.

* These objects can be placed in one of two modes, user interaction by directly clicking an on-screen button, or generatively by the system in response to an incoming Open Sound Control network message.

* The two modes can be toggled with a button click by the user at will.

* The UI for object placement by the user would involve a button menu showing thumbnail images of the various primitives that may be added. Clicking one would add the selected object to the screen.

* Each object that is placed on the screen produces and sends out an OSC message. It may do this in a loop or as a once off event. The OSC message will be used by a separate existing system to generate music.

*  As each object is placed on the screen, it may also cause existing or future placed objects to produce different OSC messages, thus changing the music produced by the external system. I'd need some way of representing the rules or relationships that govern how one object might affect the behaviour of another and thus the resulting music instructions. Ideally we'd let the end user influence these rules in some way, so that they can potentially change the generative behaviour of the system. I haven't decided whether that would be before/at system start up, or live while the system is running - but having the option of both would be handy. I'm also not sure of the best way to present the rules to the user as well as let them influence them, but maybe it could be with an on-screen UI of some kind.

* I have not decided yet whether the music that the generative 3D system causes the external music system to create is fixed length or open ended stream-like music, but I am also not sure whether that will immediately affect the implementation of the generative 3D part of the project.

* The project uses modern es6 syntax when possible, and has a build process based on yarn and esbuild. It'll be a standard web app that can run in the most common modern browsers. The 3D objects will be generated in real-time, according to user mouse input or system generated in response to OSC messages.

* In future I can imagine making the generated 3D objects more fancy by making them interact with each other more than just by simply affecting each other's resulting OSC messages - they could also visually combine together on-screen to become composite objects that generate different OSC messages again depending on how they are combined. (This would potentially require a way to define sane visual combination of objects).

* The project uses the osc npm package, via a websockets <-> udp bridge server.
