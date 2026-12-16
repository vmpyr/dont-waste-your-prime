// Slug used by quick-add space/project tokens and the autocomplete ().
export function slugify(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '-');
}
