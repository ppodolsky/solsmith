/**
 * One language for everything an editor can do. An action is a command, `move("beam", [0, 0, 100])`:
 * a verb and plain values. Whatever changes a document — a button, a script, an assistant — says it in
 * commands; they are kept in a log, and undo, redo and the history are places in that log.
 *
 * Commands are written as JavaScript calls, and `@buildkit/script/run` runs programs of them: a safe
 * part of JavaScript with variables, sums, loops and conditions, and nothing of the page around it.
 */
export * from './command';
export * from './language';
export * from './timeline';
export { outcome, patiently, type Work } from './patience';
