import { getAppName } from '../src/index';

describe('project scaffolding', () => {
  it('compiles and runs a TypeScript module under Jest', () => {
    expect(getAppName()).toBe('sdlc-github-copilot');
  });
});
