import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveLibraryDir } from '../src/libraryConfig.js';

let root;
let lib;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'snapcfg-'));
  fs.mkdirSync(path.join(root, 'config'));
  lib = path.join(root, 'kit');
  fs.mkdirSync(lib);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const writeLocal = (obj) => fs.writeFileSync(path.join(root, 'config', 'local.json'), typeof obj === 'string' ? obj : JSON.stringify(obj));

describe('resolveLibraryDir', () => {
  it('returns null when nothing is configured', () => {
    expect(resolveLibraryDir({ toolRoot: root, env: {} })).toEqual({ libraryDir: null, source: null });
  });

  it('reads config/local.json, resolving relative paths against the tool root', () => {
    writeLocal({ libraryDir: 'kit' });
    expect(resolveLibraryDir({ toolRoot: root, env: {} })).toEqual({ libraryDir: lib, source: 'config' });
  });

  it('lets SNAP_LIBRARY_DIR override the file', () => {
    const other = path.join(root, 'other');
    fs.mkdirSync(other);
    writeLocal({ libraryDir: 'kit' });
    expect(resolveLibraryDir({ toolRoot: root, env: { SNAP_LIBRARY_DIR: other } })).toEqual({ libraryDir: other, source: 'env' });
  });

  it('fails clearly on a missing folder, a file, bad JSON and a bad value', () => {
    writeLocal({ libraryDir: 'nope' });
    expect(() => resolveLibraryDir({ toolRoot: root, env: {} })).toThrow(/does not exist/);
    fs.writeFileSync(path.join(root, 'afile'), 'x');
    writeLocal({ libraryDir: 'afile' });
    expect(() => resolveLibraryDir({ toolRoot: root, env: {} })).toThrow(/not a folder/);
    writeLocal('{ nope');
    expect(() => resolveLibraryDir({ toolRoot: root, env: {} })).toThrow(/not valid JSON/);
    writeLocal({ libraryDir: 5 });
    expect(() => resolveLibraryDir({ toolRoot: root, env: {} })).toThrow(/non-empty string/);
  });
});
