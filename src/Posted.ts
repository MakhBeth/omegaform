/**
 * What a server does with a form that the browser sent by itself, before the page's code has loaded or without it. The
 * form needs `Form.withPosts`.
 */
export { type Posted, type PostedEntries as Entries, type Read, read } from "./form/posted.ts"
