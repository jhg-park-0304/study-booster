/**
 * Changes to a book's map that the learner makes on the map screen: how deep a concept goes and where it comes
 * in the order of study. Each returns a new map; the caller checks it as a whole and writes it (store.ts).
 */
import { conceptsOf, STUDIED, type BookMap, type Depth } from "./schema.ts";
import { MapError } from "./store.ts";

const copy = (map: BookMap): BookMap => structuredClone(map);

/**
 * Sets a concept's depth. Between `deep` and `skim` nothing else moves. A concept that stops being studied
 * leaves the plan and loses its status, so only one not yet started can; one that starts being studied gets a
 * status and a sitting of its own at the end of the plan.
 */
export function setDepth(map: BookMap, slug: string, depth: Depth): BookMap {
  const next = copy(map);
  const concept = conceptsOf(next).find((c) => c.concept.slug === slug)?.concept;
  if (!concept) throw new MapError(`"${slug}" is not a concept in this map`);
  const was = STUDIED.includes(concept.depth), will = STUDIED.includes(depth);
  if (was && !will) {
    if (concept.status && concept.status.state !== "todo") throw new MapError("a concept that is under way or finished stays in the plan");
    delete concept.status;
    for (const session of next.plan.sessions) session.concepts = session.concepts.filter((id) => id !== slug);
    // A sitting left with nothing in it goes; what else was to be done in it moves to the one before (or after).
    const kept = next.plan.sessions.filter((s) => s.concepts.length > 0);
    next.plan.sessions.forEach((s, i) => {
      if (s.concepts.length > 0 || !s.also || !kept.length) return;
      const to = next.plan.sessions.slice(0, i).reverse().find((o) => o.concepts.length > 0) ?? kept[0]!;
      to.also = to.also ? `${to.also}; ${s.also}` : s.also;
    });
    if (!kept.length) throw new MapError("the plan would be left with nothing to study");
    next.plan.sessions = kept;
  }
  if (!was && will) {
    concept.status = { state: "todo" };
    next.plan.sessions.push({ concepts: [slug] });
  }
  concept.depth = depth;
  return next;
}

/** Moves a concept one place earlier (-1) or later (1) in the order of study by changing places with its neighbour. */
export function moveConcept(map: BookMap, slug: string, by: -1 | 1): BookMap {
  const next = copy(map);
  const places = next.plan.sessions.flatMap((session) => session.concepts.map((_, at) => ({ session, at })));
  const here = places.findIndex((p) => p.session.concepts[p.at] === slug);
  const there = here + by;
  if (here < 0) throw new MapError(`"${slug}" is not in the plan`);
  if (there < 0 || there >= places.length) return next;
  const a = places[here]!, b = places[there]!;
  [a.session.concepts[a.at], b.session.concepts[b.at]] = [b.session.concepts[b.at]!, a.session.concepts[a.at]!];
  return next;
}

/** The order of study: every planned concept with the sitting it is in. */
export const orderOf = (map: BookMap) => map.plan.sessions.flatMap((s, i) => s.concepts.map((slug) => ({ slug, session: i + 1 })));
