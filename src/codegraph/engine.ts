/**
 * engine.ts — Code Graph engine for VibeOrchestrator
 *
 * Interfaces copied verbatim from Knowledge_Hub graph-engine.ts (head 40 lines):
 *   /mnt/xdisk/Knowledge_Hub/src/core/graph-engine.ts
 *
 * Storage: in-memory Map (id → node/edge). SQLite persistence deferred to
 * sqlite-store.ts (Week 2 milestone).
 */

// ---------------------------------------------------------------------------
// Types — copied from Knowledge_Hub/src/core/graph-engine.ts
// ---------------------------------------------------------------------------

/** Knowledge Graph Node Interface */
export interface KGNode {
  id: string;
  label: string;
  properties: Record<string, any>;
  timestamp: number;
  dataSource?: string;
}

/** Knowledge Graph Edge Interface */
export interface KGEdge {
  id: string;
  source: string;
  target: string;
  relation: string;
  properties: Record<string, any>;
  timestamp: number;
  dataSource?: string;
}

/** Knowledge Graph Triple Interface */
export interface KGTriple {
  subject: string;
  predicate: string;
  object: string;
  context?: Record<string, any>;
  timestamp: number;
  dataSource?: string;
}

/** Graph Query Interface (simplified: filters only, per task spec) */
export interface GraphQuery {
  nodeFilters?: Record<string, any>;
  edgeFilters?: Record<string, any>;
  triples?: KGTriple[];
}

// ---------------------------------------------------------------------------
// CodeGraph — in-memory graph with query + architecture extraction
// ---------------------------------------------------------------------------

export class CodeGraph {
  private nodes: Map<string, KGNode> = new Map();
  private edges: Map<string, KGEdge> = new Map();

  /** Add or replace a node by id. */
  addNode(node: KGNode): void {
    this.nodes.set(node.id, node);
  }

  /** Add or replace an edge by id. */
  addEdge(edge: KGEdge): void {
    this.edges.set(edge.id, edge);
  }

  /**
   * Query nodes + edges by property filters.
   * A filter is matched when every (key, value) pair equals the entry's
   * property (or top-level field) value. Undefined filter = match all.
   */
  query(q: GraphQuery): { nodes: KGNode[]; edges: KGEdge[] } {
    const nodes = this.filterCollection(this.nodes, q.nodeFilters);
    const edges = this.filterCollection(this.edges, q.edgeFilters);
    return { nodes, edges };
  }

  /**
   * Return dependency edges for the architecture map.
   * Convention: an edge with relation "depends_on" / "imports" / "calls"
   * is treated as a structural dependency.
   */
  getArchitecture(): KGEdge[] {
    const depRels = new Set(['depends_on', 'imports', 'calls']);
    return Array.from(this.edges.values()).filter((e) =>
      depRels.has(e.relation),
    );
  }

  /** Serialize graph to JSON string (for persist / transport). */
  toJSON(): string {
    return JSON.stringify({
      nodes: Array.from(this.nodes.values()),
      edges: Array.from(this.edges.values()),
    });
  }

  /** Deserialize a JSON string produced by toJSON() into a new CodeGraph. */
  static fromJSON(json: string): CodeGraph {
    const data = JSON.parse(json) as {
      nodes: KGNode[];
      edges: KGEdge[];
    };
    const g = new CodeGraph();
    for (const n of data.nodes ?? []) g.addNode(n);
    for (const e of data.edges ?? []) g.addEdge(e);
    return g;
  }

  /** Instance accessor matching the spec signature. */
  static fromJSONInstance(json: string): CodeGraph {
    return CodeGraph.fromJSON(json);
  }

  // ---- accessors (handy for tests / consumers) ----

  size(): { nodes: number; edges: number } {
    return { nodes: this.nodes.size, edges: this.edges.size };
  }

  getNode(id: string): KGNode | undefined {
    return this.nodes.get(id);
  }

  getEdge(id: string): KGEdge | undefined {
    return this.edges.get(id);
  }

  // ---- internal ----

  /**
   * Generic filter over a Map of nodes or edges. For each entry, look up
   * filter keys first on top-level fields (id/label/relation/source/...),
   * then on `properties`. Match = every filter key equals entry value.
   */
  private filterCollection<T extends KGNode | KGEdge>(
    coll: Map<string, T>,
    filters?: Record<string, any>,
  ): T[] {
    const all = Array.from(coll.values());
    if (!filters || Object.keys(filters).length === 0) return all;
    return all.filter((entry) => {
      for (const [k, v] of Object.entries(filters)) {
        const candidate =
          k in entry ? (entry as any)[k] : entry.properties?.[k];
        if (candidate !== v) return false;
      }
      return true;
    });
  }
}

// Convenience function so callers can do `fromJSON(s)` without class ref.
export function fromJSON(json: string): CodeGraph {
  return CodeGraph.fromJSON(json);
}
