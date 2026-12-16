//: block size/state class derivation.
import { describe, expect, it } from 'vitest';
import type { GridItem } from '../data.ts';
import { blockClasses, sizeClass, stateClasses, typeClasses } from './blockModel.ts';

describe('sizeClass', () => {
  it('compact below 30 minutes', () => {
    expect(sizeClass(1)).toBe('blk--compact');
    expect(sizeClass(29)).toBe('blk--compact');
  });

  it('short 30–44 minutes', () => {
    expect(sizeClass(30)).toBe('blk--short');
    expect(sizeClass(44)).toBe('blk--short');
  });

  it('normal 45–89 minutes', () => {
    expect(sizeClass(45)).toBe('blk--normal');
    expect(sizeClass(89)).toBe('blk--normal');
  });

  it('full 90+ minutes', () => {
    expect(sizeClass(90)).toBe('blk--full');
    expect(sizeClass(180)).toBe('blk--full');
  });
});

function item(partial: Partial<GridItem> = {}): GridItem {
  return {
    id: 't1',
    type: 'task',
    title: 'Study',
    startAt: 1_700_000_000_000,
    endAt: 1_700_003_600_000,
    color: 'indigo',
    projectColor: null,
    spaceName: 'Exam',
    busy: true,
    status: 'scheduled',
    ...partial,
  };
}

describe('stateClasses', () => {
  it('maps task status to state classes', () => {
    expect(stateClasses(item({ status: 'done' }))).toContain('is-done');
    expect(stateClasses(item({ status: 'skipped' }))).toContain('is-skipped');
    expect(stateClasses(item({ status: 'in_progress' }))).toContain('is-progress');
    expect(stateClasses(item({ missed: true }))).toContain('is-missed');
  });

  it('adds flag classes', () => {
    const cls = stateClasses(item(), {
      selected: true,
      dragging: true,
      ghost: true,
      conflict: true,
    });
    expect(cls).toEqual(
      expect.arrayContaining(['is-selected', 'is-dragging', 'is-ghost', 'is-conflict']),
    );
  });
});

describe('typeClasses', () => {
  it('events get blk--event, free events get blk--free', () => {
    expect(typeClasses(item({ type: 'event', busy: true }))).toContain('blk--event');
    expect(typeClasses(item({ type: 'event', busy: false }))).toContain('blk--free');
  });

  it('project items get the project top bar', () => {
    expect(typeClasses(item({ projectColor: 'orange' }))).toContain('blk--project');
  });

  it('night-placed tasks get blk--night', () => {
    expect(typeClasses(item({ nightPlaced: true }))).toContain('blk--night');
  });
});

describe('blockClasses', () => {
  it('combines size + type + state', () => {
    const classes = blockClasses(item({ type: 'event', busy: false, status: 'done' }), {
      night: true,
    });
    expect(classes).toEqual(
      expect.arrayContaining(['blk--normal', 'blk--event', 'blk--free', 'is-done', 'blk--night']),
    );
  });

  it('flags a dragged selected block', () => {
    const classes = blockClasses(item(), { selected: true, dragging: true });
    expect(classes).toEqual(expect.arrayContaining(['is-selected', 'is-dragging']));
  });
});
