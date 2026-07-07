/**
 * sqlite-store.ts — SQLite persistence for CodeGraph
 *
 * Stores KGNode / KGEdge (defined in engine.ts) in two tables:
 *   nodes (id TEXT PRIMARY KEY, label, properties JSON, timestamp, dataSource)
 *   edges (id TEXT PRIMARY KEY, source, target, relation, properties JSON, timestamp, dataSource)
 *
 * Uses better-sqlite3 (synchronous, fast, single-connection). Prepared
 * statements are reused across calls. Schema is created idempotently on
 * construction via IF NOT EXISTS.
 */

import Database = require('better-sqlite3');
import type { Database as DB, Statement } from 'better-sqlite3';
import type { KGNode, KGEdge } from '../codegraph/engine';

// ---------------------------------------------------------------------------
// Schema DDL — kept inline so the store is self-bootstrapping.
// ---------------------------------------------------------------------------

const NODES_DDL = `
  CREATE TABLE IF NOT EXISTS nodes (
    id         TEXT PRIMARY KEY,
    label      TEXT,
    properties TEXT,    -- JSON-encoded Record<string, any>
    timestamp  INTEGER,
    dataSource TEXT
  );
`;

const EDGES_DDL = `
  CREATE TABLE IF NOT EXISTS edges (
    id         TEXT PRIMARY KEY,
    source     TEXT,
    target     TEXT,
    relation   TEXT,
    properties TEXT,    -- JSON-encoded Record<string, any>
    timestamp  INTEGER,
    dataSource TEXT
  );
`;

const NODES_INDEX = `CREATE INDEX IF NOT EXISTS idx_nodes_label ON nodes(label);`;
const EDGES_INDEX_SRC = `CREATE INDEX IF NOT EXISTS idx_edges_source ON edges(source);`;
const EDGES_INDEX_TGT = `CREATE INDEX IF NOT EXISTS idx_edges_target ON edges(target);`;

// ---------------------------------------------------------------------------
// GraphSQLiteStore
// ---------------------------------------------------------------------------

export class GraphSQLiteStore {
  private db: DB;
  private stmtNode: Statement;
  private stmtEdge: Statement;

  /**
   * Open (or create) the SQLite DB at dbPath, bootstrap schema, and
   * prepare the upsert statements used by saveNode / saveEdge.
   */
  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(NODES_DDL);
    this.db.exec(EDGES_DDL);
    this.db.exec(NODES_INDEX);
    this.db.exec(EDGES_INDEX_SRC);
    this.db.exec(EDGES_INDEX_TGT);

    // INSERT OR REPLACE = upsert on PRIMARY KEY (id).
    this.stmtNode = this.db.prepare(
      `INSERT OR REPLACE INTO nodes (id, label, properties, timestamp, dataSource)
       VALUES (@id, @label, @properties, @timestamp, @dataSource);`,
    );
    this.stmtEdge = this.db.prepare(
      `INSERT OR REPLACE INTO edges (id, source, target, relation, properties, timestamp, dataSource)
       VALUES (@id, @source, @target, @relation, @properties, @timestamp, @dataSource);`,
    );
  }

  /** Insert or replace a node by id. */
  saveNode(node: KGNode): void {
    this.stmtNode.run({
      id: node.id,
      label: node.label,
      properties: JSON.stringify(node.properties ?? {}),
      timestamp: node.timestamp,
      dataSource: node.dataSource ?? null,
    });
  }

  /** Insert or replace an edge by id. */
  saveEdge(edge: KGEdge): void {
    this.stmtEdge.run({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      relation: edge.relation,
      properties: JSON.stringify(edge.properties ?? {}),
      timestamp: edge.timestamp,
      dataSource: edge.dataSource ?? null,
    });
  }

  /** Load a single node by id (or undefined). */
  getNode(id: string): KGNode | undefined {
    const row = this.db.prepare(`SELECT * FROM nodes WHERE id = ?;`).get(id) as
      | NodeRow
      | undefined;
    return row ? this.rowToNode(row) : undefined;
  }

  /** Load a single edge by id (or undefined). */
  getEdge(id: string): KGEdge | undefined {
    const row = this.db.prepare(`SELECT * FROM edges WHERE id = ?;`).get(id) as
      | EdgeRow
      | undefined;
    return row ? this.rowToEdge(row) : undefined;
  }

  /** Total node + edge counts (handy for tests / dashboards). */
  size(): { nodes: number; edges: number } {
    const nodes = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM nodes;`).get() as { n: number }
    ).n;
    const edges = (
      this.db.prepare(`SELECT COUNT(*) AS n FROM edges;`).get() as { n: number }
    ).n;
    return { nodes, edges };
  }

  /** Close the underlying connection. Safe to call once at shutdown. */
  close(): void {
    try {
      this.db.close();
    } catch {
      /* already closed — ignore */
    }
  }

  // -------------------------------------------------------------------
  // Internal
  // -------------------------------------------------------------------

  private rowToNode(row: NodeRow): KGNode {
    return {
      id: row.id,
      label: row.label,
      properties: this.parseProps(row.properties),
      timestamp: row.timestamp,
      dataSource: row.dataSource ?? undefined,
    };
  }

  private rowToEdge(row: EdgeRow): KGEdge {
    return {
      id: row.id,
      source: row.source,
      target: row.target,
      relation: row.relation,
      properties: this.parseProps(row.properties),
      timestamp: row.timestamp,
      dataSource: row.dataSource ?? undefined,
    };
  }

  private parseProps(raw: string | null | undefined): Record<string, any> {
    if (!raw) return {};
    try {
      return JSON.parse(raw) as Record<string, any>;
    } catch {
      return {};
    }
  }
}

// Internal row shapes (mirror the DDL columns).
interface NodeRow {
  id: string;
  label: string;
  properties: string | null;
  timestamp: number;
  dataSource: string | null;
}

interface EdgeRow {
  id: string;
  source: string;
  target: string;
  relation: string;
  properties: string | null;
  timestamp: number;
  dataSource: string | null;
}
