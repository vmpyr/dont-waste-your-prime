// Drawer-feature transient state: modals + scope dialog + new-item drafts.
// Server data stays in TanStack Query; only open/close + drafts live here.
import { create } from 'zustand';
import type { EventDraft, RoutineDraft, Scope, TaskDraft } from '@prime/contracts';

export type SpaceModalState = { spaceId: string | 'new' } | null;
export type ProjectModalState = { spaceId: string; projectId: string | 'new' } | null;

export interface ScopeRequest {
  /** Dialog title, e.g. "Change recurring task". */
  title: string;
  /** Row label, e.g. "Math practice · Wed 16:00–17:00". */
  itemLabel: string;
  variant: 'edit' | 'delete';
  defaultScope: Scope;
  /** "From <date>" copy for this-and-following. */
  followingDate?: string;
  /** Subtitle override for the "All occurrences" option (kind-specific copy). */
  subAll?: string;
  /** Subtitle override for "All occurrences" in the delete variant. */
  subAllDelete?: string;
  /** Called with the chosen scope when Apply/Delete is pressed. */
  onApply: (scope: Scope) => void;
}

interface DrawerFeatureState {
  spaceModal: SpaceModalState;
  projectModal: ProjectModalState;
  scope: ScopeRequest | null;
  /** Draft for a routine being created via openRoutineDrawer('new', draft). */
  newRoutineDraft: RoutineDraft | null;
  /** Drafts for items created via openTaskDrawer/openEventDrawer('new', draft). */
  newTaskDraft: TaskDraft | null;
  newEventDraft: EventDraft | null;

  openSpaceModal: (state: SpaceModalState) => void;
  closeSpaceModal: () => void;
  openProjectModal: (state: ProjectModalState) => void;
  closeProjectModal: () => void;
  openScope: (request: ScopeRequest) => void;
  closeScope: () => void;
  setNewRoutineDraft: (draft: RoutineDraft | null) => void;
  setNewTaskDraft: (draft: TaskDraft | null) => void;
  setNewEventDraft: (draft: EventDraft | null) => void;
}

export const useDrawerFeature = create<DrawerFeatureState>((set) => ({
  spaceModal: null,
  projectModal: null,
  scope: null,
  newRoutineDraft: null,
  newTaskDraft: null,
  newEventDraft: null,

  openSpaceModal: (spaceModal) => set({ spaceModal }),
  closeSpaceModal: () => set({ spaceModal: null }),
  openProjectModal: (projectModal) => set({ projectModal }),
  closeProjectModal: () => set({ projectModal: null }),
  openScope: (scope) => set({ scope }),
  closeScope: () => set({ scope: null }),
  setNewRoutineDraft: (newRoutineDraft) => set({ newRoutineDraft }),
  setNewTaskDraft: (newTaskDraft) => set({ newTaskDraft }),
  setNewEventDraft: (newEventDraft) => set({ newEventDraft }),
}));
