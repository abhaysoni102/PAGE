import { newId, nowISO } from '../core/ids';
import { COLLECTION, type Database, type Entity, type EntityKind, type ID, type Link } from '../core/types';

/**
 * The link graph.
 *
 * Links are stored once and read in both directions. A strategy linked to a
 * deadline is the same row as that deadline linked to the strategy, which is
 * what keeps "and vice versa" true by construction rather than by remembering
 * to write the mirror row.
 */

function sameEdge(link: Link, aKind: EntityKind, aId: ID, bKind: EntityKind, bId: ID): boolean {
  return (
    (link.fromKind === aKind && link.fromId === aId && link.toKind === bKind && link.toId === bId) ||
    (link.fromKind === bKind && link.fromId === bId && link.toKind === aKind && link.toId === aId)
  );
}

export function linkExists(
  links: Link[],
  aKind: EntityKind, aId: ID,
  bKind: EntityKind, bId: ID,
): boolean {
  return links.some((l) => sameEdge(l, aKind, aId, bKind, bId));
}

export function makeLink(
  fromKind: EntityKind, fromId: ID,
  toKind: EntityKind, toId: ID,
): Link {
  return { id: newId('lnk_'), fromKind, fromId, toKind, toId, createdAt: nowISO() };
}

/** Every id of `wantKind` connected to the given entity. */
export function linkedIds(
  links: Link[],
  kind: EntityKind, id: ID,
  wantKind: EntityKind,
): ID[] {
  const out = new Set<ID>();
  for (const l of links) {
    if (l.fromKind === kind && l.fromId === id && l.toKind === wantKind) out.add(l.toId);
    else if (l.toKind === kind && l.toId === id && l.fromKind === wantKind) out.add(l.fromId);
  }
  return [...out];
}

/** Resolve linked ids into the records themselves, skipping archived ones. */
export function linkedEntities<K extends EntityKind>(
  db: Database,
  kind: EntityKind, id: ID,
  wantKind: K,
): Entity[] {
  const ids = new Set(linkedIds(db.links, kind, id, wantKind));
  const collection = db[COLLECTION[wantKind]] as unknown as Entity[];
  return collection.filter((e) => ids.has(e.id) && !e.archived);
}

/** Every neighbour of an entity, grouped by kind — used by the detail panels. */
export function neighbours(db: Database, kind: EntityKind, id: ID): Record<EntityKind, Entity[]> {
  return {
    deadline: linkedEntities(db, kind, id, 'deadline'),
    strategy: linkedEntities(db, kind, id, 'strategy'),
    plan: linkedEntities(db, kind, id, 'plan'),
    execution: linkedEntities(db, kind, id, 'execution'),
  };
}

/** Drop every link touching an entity. Called when one is deleted. */
export function pruneLinks(links: Link[], kind: EntityKind, id: ID): Link[] {
  return links.filter(
    (l) => !((l.fromKind === kind && l.fromId === id) || (l.toKind === kind && l.toId === id)),
  );
}

export function countLinks(links: Link[], kind: EntityKind, id: ID): number {
  return links.filter(
    (l) => (l.fromKind === kind && l.fromId === id) || (l.toKind === kind && l.toId === id),
  ).length;
}
