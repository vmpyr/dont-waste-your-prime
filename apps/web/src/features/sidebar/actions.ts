// Sidebar-owned mutation actions: offline-capable optimistic space/project
// visibility toggles + archive. Registered at boot by register.tsx.
import type { QueryClient } from '@tanstack/react-query';
import {
  archiveSpace,
  patchProject,
  patchSpace,
  type ProjectDTO,
  type SpaceDTO,
} from '@prime/contracts';
import { defineAction, type ActionHandle } from '../../api/actions.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { queryClient } from '../../app/queryClient.ts';
import { runAction } from '../completion/runAction.ts';

const SPACE_ROOTS = ['spaces', 'calendar', 'tasks', 'upcoming'] as const;

function spacesCache(qc: QueryClient): SpaceDTO[] {
  return qc.getQueryData<SpaceDTO[]>(queryKeys.spaces()) ?? [];
}

function setSpaces(qc: QueryClient, updater: (list: SpaceDTO[]) => SpaceDTO[]): void {
  qc.setQueryData<SpaceDTO[]>(queryKeys.spaces(), (list) => updater(list ?? []));
}

/** Flip the eye toggle in the spaces cache, optimistically. */
export const toggleSpaceVisibilityAction: ActionHandle<typeof patchSpace> = defineAction({
  name: 'toggleSpaceVisibility',
  endpoint: patchSpace,
  optimistic: (qc, input) => {
    const { params, body } = input as { params: { id: string }; body: { visible: boolean } };
    setSpaces(qc, (list) =>
      list.map((s) => (s.id === params.id ? { ...s, visible: body.visible, version: s.version + 1 } : s)),
    );
  },
  onSuccess: (qc, data) => {
    const space = data as SpaceDTO;
    setSpaces(qc, (list) => list.map((s) => (s.id === space.id ? space : s)));
  },
  rollback: (qc) => {
    qc.invalidateQueries({ queryKey: queryKeys.spaces() });
  },
  invalidate: [...SPACE_ROOTS],
});

/** Project eye toggle inside the spaces tree. */
export const toggleProjectVisibilityAction: ActionHandle<typeof patchProject> = defineAction({
  name: 'toggleProjectVisibility',
  endpoint: patchProject,
  optimistic: (qc, input) => {
    const { params, body } = input as { params: { id: string }; body: { visible: boolean } };
    setSpaces(qc, (list) =>
      list.map((s) => ({
        ...s,
        projects: s.projects.map((p) =>
          p.id === params.id ? { ...p, visible: body.visible, version: p.version + 1 } : p,
        ),
      })),
    );
  },
  onSuccess: (qc, data) => {
    const project = data as ProjectDTO;
    setSpaces(qc, (list) =>
      list.map((s) => ({
        ...s,
        projects: s.projects.map((p) => (p.id === project.id ? project : p)),
      })),
    );
  },
  rollback: (qc) => {
    qc.invalidateQueries({ queryKey: queryKeys.spaces() });
  },
  invalidate: [...SPACE_ROOTS],
});

/** Archive: remove the space from the visible list right away. */
export const archiveSpaceSidebarAction: ActionHandle<typeof archiveSpace> = defineAction({
  name: 'archiveSpaceSidebar',
  endpoint: archiveSpace,
  optimistic: (qc, input) => {
    const { params } = input as { params: { id: string } };
    setSpaces(qc, (list) => list.filter((s) => s.id !== params.id));
  },
  onSuccess: (qc, data) => {
    const space = data as SpaceDTO;
    setSpaces(qc, (list) => list.filter((s) => s.id !== space.id));
  },
  rollback: (qc) => {
    qc.invalidateQueries({ queryKey: queryKeys.spaces() });
  },
  invalidate: [...SPACE_ROOTS],
});

/** Module-level toggle for the 1–9 commands (runs outside React). */
export function toggleSpaceVisibilityById(id: string): void {
  const space = spacesCache(queryClient).find((s) => s.id === id);
  if (space) {
    runAction(toggleSpaceVisibilityAction, { params: { id }, body: { visible: !space.visible } });
  }
}
