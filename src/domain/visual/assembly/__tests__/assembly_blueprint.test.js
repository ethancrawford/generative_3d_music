import { describe, it, expect } from 'vitest';
import { AssemblyBlueprint } from '../AssemblyBlueprint.js';

const blueprint = new AssemblyBlueprint({
  id: 'b',
  slots: [
    { id: 'core', acceptsTags: ['core'] },
    { id: 'arm_1', acceptsTags: ['arm'], dependsOn: ['core'], attachTo: 'core', attachSnapRole: 'mount', ownSnapRole: 'base' },
    { id: 'arm_2', acceptsTags: ['arm'], dependsOn: ['core'], attachTo: 'core', attachSnapRole: 'mount', ownSnapRole: 'base' },
  ]
});
const part = (tag, ...roles) => ({ tags: [tag], snapPoints: roles.map(role => ({ role })) });
const accepts = (slotId, candidate) => blueprint.accepts(blueprint.getSlot(slotId), candidate);

describe('AssemblyBlueprint.accepts', () => {
  it('needs an accepted tag', () => {
    expect(accepts('arm_1', part('arm', 'base'))).toBe(true);
    expect(accepts('arm_1', part('leg', 'base'))).toBe(false);
  });

  it('needs the role the part attaches by', () => {
    expect(accepts('arm_1', part('arm', 'other', null))).toBe(false);
    expect(accepts('arm_1', { tags: ['arm'] })).toBe(false);
  });

  it('needs one snap point for every slot that will attach to it', () => {
    expect(accepts('core', part('core', 'mount'))).toBe(false);
    expect(accepts('core', part('core', 'mount', 'mount'))).toBe(true);
  });

  it('never matches a slot missing its roles to unlabelled snap points', () => {
    const incomplete = new AssemblyBlueprint({ id: 'x', slots: [{ id: 'a', acceptsTags: ['arm'], attachTo: 'core' }] });
    expect(incomplete.accepts(incomplete.slots[0], part('arm', null))).toBe(false);
  });
});
