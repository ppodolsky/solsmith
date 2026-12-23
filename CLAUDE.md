# Rules for agents

Layout, conventions and commands are in [README.md](README.md). Run `pnpm check` before every commit.

## The interface is simple and intuitive

This goes for every screen, new or changed.

- **The answer first.** The top of a screen says what the visitor came for; next to it is only what they need to act.
- **Little text.** One short line instead of a paragraph. If a control needs explaining, make the control clearer first.
- **The rest folds away.** Formulas, sources, details and rare settings open on a tap (`Fold` and `FoldCard` in `components/fold.tsx`),
  with sensible values chosen beforehand.
- **Nothing twice.** One place for each action and each fact.
- **Safety stays in sight, briefly.** What a result does not cover is one short sentence next to it, never only in a fold.
- **Look before publishing.** Check screenshots on a computer and at 360 px, in English and Russian, and cut what is not needed.
