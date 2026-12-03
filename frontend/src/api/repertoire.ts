// /api/repertoire: the theory of the openings (Lichess dataset).
import { apiGet } from './client'
import type { Color } from './types'

// Mirrors RepertoireOpening / RepertoireFamily in backend/app/schemas.py.
export interface RepertoireOpening {
  name: string
  eco: string
  reference_line: string
  lines: number
  default_color: Color
}

export interface RepertoireFamily extends RepertoireOpening {
  variations: RepertoireOpening[]
}

// Mirrors RepertoireNode: san/uci are null only on the root (starting position).
export interface RepertoireNode {
  san: string | null
  uci: string | null
  fen: string
  ply: number
  popularity: number
  opening: { eco: string; name: string } | null
  // Most mainstream first; empty at the end of a line
  children: RepertoireNode[]
}

export interface RepertoireTree {
  name: string
  eco: string
  reference_line: string
  lines: number
  tree: RepertoireNode
}

export async function fetchRepertoireCatalog(): Promise<RepertoireFamily[]> {
  const data = await apiGet<{ families: RepertoireFamily[] }>('/repertoire/catalog')
  return data.families
}

export function fetchRepertoireTree(name: string): Promise<RepertoireTree> {
  return apiGet<RepertoireTree>(`/repertoire/tree?name=${encodeURIComponent(name)}`)
}
