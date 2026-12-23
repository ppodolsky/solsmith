import { useEffect } from 'react';
import { useStore } from 'zustand';
import { useProject } from './store';

/** Undo / redo of the design and the field work (one history, whichever mode is open). */
export function useHistory() {
  const { undo, redo, pastStates, futureStates } = useStore(useProject.temporal);
  return { undo: () => undo(), redo: () => redo(), canUndo: pastStates.length > 0, canRedo: futureStates.length > 0 };
}

export const isTyping = (e: KeyboardEvent): boolean =>
  e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;

/** Ctrl/⌘-Z, Shift-Ctrl/⌘-Z and Ctrl-Y while a mode is open (text fields keep their own undo). */
export function useHistoryKeys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (isTyping(e) || !(e.metaKey || e.ctrlKey) || (key !== 'z' && key !== 'y')) return;
      e.preventDefault();
      const { undo, redo } = useProject.temporal.getState();
      if (key === 'y' || e.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
