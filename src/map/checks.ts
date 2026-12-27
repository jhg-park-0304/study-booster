/** What a map must satisfy beyond its shape. The messages name the concept, since a map is edited by slug. */
import type { Issue } from "../lesson/refs.ts";
import { conceptsOf, STUDIED, type BookMap } from "./schema.ts";

export function checkMap(map: BookMap): Issue[] {
  const issues: Issue[] = [];
  const all = conceptsOf(map);
  const bySlug = new Map<string, (typeof all)[number]["concept"]>();
  for (const { concept } of all) {
    if (bySlug.has(concept.slug)) issues.push({ path: concept.slug, message: "this slug is used by two concepts" });
    bySlug.set(concept.slug, concept);
    const studied = STUDIED.includes(concept.depth);
    if (studied && !concept.status) issues.push({ path: concept.slug, message: `a ${concept.depth} concept needs a status` });
    if (!studied && concept.status) issues.push({ path: concept.slug, message: `a ${concept.depth} concept is not studied, so it has no status; change its depth first` });
    if (concept.source) {
      const file = map.book.sources?.find((f) => f.file === concept.source!.file);
      if (!file) issues.push({ path: concept.slug, message: `its pages are in "${concept.source.file}", which is not one of the book's files` });
      else if (concept.source.from > concept.source.to || concept.source.to > file.pages) issues.push({ path: concept.slug, message: `pages ${concept.source.from}-${concept.source.to} are not in "${file.file}", which has ${file.pages}` });
    }
  }
  const files = (map.book.sources ?? []).map((f) => f.file);
  if (new Set(files).size !== files.length) issues.push({ path: "book.sources", message: "a file is named twice" });

  const chapters = map.parts.flatMap((p) => p.chapters.map((c) => c.number));
  chapters.forEach((n, i) => {
    if (i > 0 && n <= chapters[i - 1]!) issues.push({ path: `chapter ${n}`, message: "chapters must be in ascending order, each number once" });
  });

  const planned = new Set<string>();
  map.plan.sessions.forEach((s, i) => {
    for (const id of s.concepts) {
      const path = `session ${i + 1}`;
      const concept = bySlug.get(id);
      if (!concept) issues.push({ path, message: `"${id}" is not a concept in this map` });
      else if (!STUDIED.includes(concept.depth)) issues.push({ path, message: `"${id}" is ${concept.depth}, which is not studied` });
      if (planned.has(id)) issues.push({ path, message: `"${id}" is already in an earlier session` });
      planned.add(id);
    }
  });
  // A concept added while studying may not have a session yet; that is worth knowing, not an error.
  for (const { concept } of all) {
    if (STUDIED.includes(concept.depth) && !planned.has(concept.slug)) issues.push({ path: concept.slug, message: "not in any session of the plan", level: "warning" });
  }
  return issues;
}
