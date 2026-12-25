// TypeScript (Node.js ESM, Windows) — Global & Per-Profile Browser Extensions Manager

import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { getDb } from './db.js';

export type ExtensionRow = {
  id: number;
  name: string;
  version: string;
  description: string;
  path: string;
  enabled: number;
  scope: 'all' | 'selected';
  profile_ids_json: string;
  created_at: string;
};

export function listExtensions(): ExtensionRow[] {
  return getDb().prepare(`SELECT * FROM extensions ORDER BY id DESC`).all() as ExtensionRow[];
}

export function addExtension(input: {
  path: string;
  name?: string;
  scope?: 'all' | 'selected';
  profile_ids?: number[];
}): ExtensionRow {
  const dirPath = String(input.path || '').trim().replace(/^["']|["']$/g, '');
  if (!dirPath || !existsSync(dirPath)) {
    throw new Error(`Không tìm thấy thư mục Extension: ${dirPath}`);
  }
  const manifestPath = join(dirPath, 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`Thư mục "${dirPath}" không chứa manifest.json (cần giải nén extension trước)`);
  }

  let manifestName = basename(dirPath);
  let version = '1.0.0';
  let description = '';
  try {
    const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (m.name && !String(m.name).startsWith('__MSG_')) manifestName = String(m.name);
    if (m.version) version = String(m.version);
    if (m.description && !String(m.description).startsWith('__MSG_')) description = String(m.description).slice(0, 180);
  } catch {}

  const now = new Date().toISOString();
  const res = getDb()
    .prepare(
      `INSERT INTO extensions (name, version, description, path, enabled, scope, profile_ids_json, created_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
    )
    .run(
      (input.name || manifestName).trim(),
      version,
      description,
      dirPath,
      input.scope === 'selected' ? 'selected' : 'all',
      JSON.stringify(Array.isArray(input.profile_ids) ? input.profile_ids : []),
      now,
    );
  return getDb().prepare(`SELECT * FROM extensions WHERE id = ?`).get(Number(res.lastInsertRowid)) as ExtensionRow;
}

export function updateExtension(
  id: number,
  patch: { enabled?: number; scope?: 'all' | 'selected'; profile_ids?: number[] },
): ExtensionRow | null {
  const existing = getDb().prepare(`SELECT * FROM extensions WHERE id = ?`).get(id) as ExtensionRow | undefined;
  if (!existing) return null;
  getDb()
    .prepare(`UPDATE extensions SET enabled = ?, scope = ?, profile_ids_json = ? WHERE id = ?`)
    .run(
      patch.enabled !== undefined ? Number(patch.enabled) : existing.enabled,
      patch.scope ?? existing.scope,
      patch.profile_ids !== undefined ? JSON.stringify(patch.profile_ids) : existing.profile_ids_json,
      id,
    );
  return getDb().prepare(`SELECT * FROM extensions WHERE id = ?`).get(id) as ExtensionRow;
}

export function deleteExtension(id: number): boolean {
  const res = getDb().prepare(`DELETE FROM extensions WHERE id = ?`).run(id);
  return Number(res.changes) > 0;
}

export function getExtensionPathsForProfile(profileId: number): string[] {
  const all = listExtensions();
  const out: string[] = [];
  for (const ext of all) {
    if (!ext.enabled || !existsSync(join(ext.path, 'manifest.json'))) continue;
    if (ext.scope === 'all') {
      out.push(ext.path);
    } else {
      try {
        const ids = JSON.parse(ext.profile_ids_json || '[]') as number[];
        if (Array.isArray(ids) && ids.includes(profileId)) out.push(ext.path);
      } catch {}
    }
  }
  return out;
}
