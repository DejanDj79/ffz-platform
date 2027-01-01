/** Keep historical internal metadata out of the editable/tag display fields. */
export function userTradeTags(tags: string[]) {
  return tags.filter((tag) => !tag.startsWith("FFZ:"));
}

/** Editing the trade never deletes previously saved internal metadata. */
export function mergeUserTradeTags(previous: string[], edited: string[]) {
  return [...new Set([...userTradeTags(edited), ...previous.filter((tag) => tag.startsWith("FFZ:"))])];
}
