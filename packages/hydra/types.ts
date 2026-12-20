/**
 * TypeScript types that model a Hydra JSON-LD API documentation response.
 *
 * These are pure data types — no React, no hooks, no side effects.
 */

import type { EmbeddedLinesSchema, FormLayout, WorkflowSchema } from '@nubitio/crud';
export type { EmbeddedLinesSchema, WorkflowSchema, WorkflowTransitionSchema } from '@nubitio/crud';

// ---------------------------------------------------------------------------
// Raw Hydra JSON-LD shapes (from /api/docs.jsonld)
// ---------------------------------------------------------------------------

export interface HydraProperty {
  '@id': string;
  '@type': string; // e.g. "rdf:Property", "Link"
  label: string;
  supportedOperation?: HydraSupportedOperation[];
  /**
   * In real API Platform responses this can be:
   *   - a plain string: "xmls:string", "#Company"
   *   - an IRI object: { "@id": "http://www.w3.org/2001/XMLSchema#string" }
   *   - null or undefined
   * Use normalizeRange() in openApiParser.ts to safely extract a string.
   */
  range?: unknown;
  /**
   * Newer API Platform releases (Hydra 2021 `memberAssertion`) type a collection
   * link with `range: "hydra:Collection"` and name the member class here:
   * `{ property: { '@id': 'rdf:type' }, object: { '@id': '#Category' } }`.
   * Use entrypointTargetClass() in openApiParser.ts to read it.
   */
  memberAssertion?: unknown;
  /**
   * `1` on a to-one relation. API Platform also types some to-one relations as `Link` (e.g. a ManyToOne to an
   * entity with its own item operation), and this is then the only thing telling them apart from a collection.
   */
  'owl:maxCardinality'?: number;
}

/**
 * UI display hints injected by the backend via `#[ApiProperty(openapiContext: ['x-crud' => [...]])]`.
 * All properties are optional — absent means "use inferred value".
 */
export interface CrudHints {
  /** Override whether the field is shown in the filter row. */
  filterable?: boolean;
  /** Override whether the field can be sorted in the grid. */
  sortable?: boolean;
  /**
   * When true, the column is hidden from the grid (the form still shows the field).
   * @deprecated Prefer `hideInGrid`.
   */
  hidden?: boolean;
  /** When true, hide the column from the grid. Preferred over `hidden`. */
  hideInGrid?: boolean;
  /**
   * When false, exclude from the create/edit form (the grid still shows the column).
   * @deprecated Prefer `showInForm`.
   */
  visibleOnForm?: boolean;
  /** When false, exclude from the form. Preferred over `visibleOnForm`. */
  showInForm?: boolean;
  /** When true, render as read-only in the create/edit form. */
  readonly?: boolean;
  /** Column display order. */
  order?: number;
  /** Column width in pixels or as a CSS string. */
  width?: number;
  /**
   * Decimal places used when serializing a numeric/currency field. Set to 0 for
   * a column that stores minor units as an integer, which would otherwise be
   * sent as "1234.00" and rejected by an integer column.
   */
  precision?: number;
  /** Render the enum value using a richer presentation such as a badge. */
  presentation?: 'badge';
  /** Visual tone per enum value when `presentation` is `badge`. */
  toneByValue?: Record<string, string>;
  /**
   * Display label per enum value, e.g. `{ online: 'En línea' }`. Used for the
   * grid cell, the filter dropdown and the form select. Values without an
   * entry keep the humanised value ('pending_review' → 'Pending Review').
   * nubitio/api-platform fills it from `<property key>.options.<value>`
   * translations, so most apps never write it by hand.
   */
  labelByValue?: Record<string, string>;
  /**
   * MONEY fields only: the ISO 4217 currency to assume while the amount is
   * still empty (a fresh create form). A value with its own currency always
   * wins; without this hint the field falls back to
   * `configureCore({ currency })` and finally 'EUR'.
   */
  currency?: string;
  /** MONEY fields only: decimal places accepted while typing. Defaults to the value's own scale, then 2. */
  scale?: number;
  /**
   * Render hint.
   *
   * 'money' is the exact form: the property is published as
   * `{ amount, currency, scale }` and never converted to a JavaScript number.
   * 'currency' is the older decimal-as-string form, kept for resources that
   * have not moved over. 'image'/'file' map media relations
   * (nubitio/admin-bundle Media or compatible) to instant upload controls that
   * submit the media IRI.
   */
  format?: 'money' | 'currency' | 'image' | 'file';
  /** Include this column in the server-side grid summary footer. */
  summable?: boolean;
  /** Aggregate function for summable columns. @default 'sum' */
  summaryType?: 'sum' | 'count' | 'avg' | 'min' | 'max';
  /**
   * Set on an entity-relation property (e.g. `Cotizacion::$proveedor`).
   * Names the property of the *related* resource to display in pickers,
   * columns and form labels for this relation specifically — takes priority
   * over `displayField` and the built-in name-heuristic. Use this when the
   * same related entity should show a different field depending on which
   * relation is pointing at it; for the common case (one natural label per
   * entity), prefer `displayField` on the related entity itself so every
   * relation to it picks it up automatically.
   *
   *   #[ApiProperty(openapiContext: ['x-crud' => ['textField' => 'razonSocial']])]
   *   private ?Actor $proveedor = null;
   */
  textField?: string;
  /**
   * Set on a property of the entity being *referenced* (e.g.
   * `CentroCosto::$nombre`), not on the relation that points to it. Declares
   * "this is the natural human-readable label for this entity" once, so
   * every relation to it — anywhere in the app, present or future — resolves
   * to the right field without per-relation configuration. Falls back to the
   * built-in name-heuristic (`name`, `nombre`, `businessName`, `description`,
   * `descripcion`, …) when no field on the related entity sets this.
   *
   *   #[ApiProperty(openapiContext: ['x-crud' => ['displayField' => true]])]
   *   private string $nombre = '';
   */
  displayField?: boolean;
}

export interface HydraSupportedProperty {
  '@type': 'SupportedProperty';
  property: HydraProperty;
  /**
   * Human-readable translated label provided by the backend (e.g. via API
   * Platform `description` → `title` on the outer SupportedProperty wrapper).
   * This is the field we want for display — e.g. "Nombre" for a Spanish locale.
   * Preferred over the auto-derived capitalised property name when present.
   *
   * Note: the inner `property.label` holds the raw technical property name
   * (e.g. "name") and is NOT translated. Only the outer `title` / `hydra:title`
   * on this wrapper carries the translated human-readable label.
   */
  title: string;
  /**
   * Alternative JSON-LD key for the same translated title, present in some
   * API Platform response variants.
   */
  'hydra:title'?: string;
  required?: boolean;
  readable?: boolean;
  writeable?: boolean;
  /**
   * UI CRUD hints injected by `TranslatedDocumentationNormalizer` from
   * `#[ApiProperty(openapiContext: ['x-crud' => [...]])]` on the PHP entity.
   */
  'x-crud'?: CrudHints;
  /**
   * Allowed values forwarded by `TranslatedDocumentationNormalizer` from
   * `#[ApiProperty(openapiContext: ['enum' => [...]])]`. When present, the
   * field mapper renders a select control instead of a free-text input.
   */
  enum?: Array<string | number>;
}

/**
 * A single entry from `supportedOperation` on a Hydra class.
 * API Platform serialises the HTTP method as either `hydra:method` or `method`
 * depending on the AP version; we accept both so parsing never silently drops
 * an operation.
 *
 * Note: the outer array key is the compact `supportedOperation` (no `hydra:` prefix)
 * as confirmed from the /api/docs.jsonld wire format.
 */
export interface HydraSupportedOperation {
  'hydra:method'?: string;
  method?: string;
}

export interface SequenceSchema {
  field: string;
  name?: string;
  prefix?: string;
  padding?: number;
  scope?: string[];
}

/** Master-detail line metadata from nubitio/admin-bundle EmbeddedLinesDocumentationNormalizer. */
export interface HydraClass {
  '@id': string; // e.g. "#Branch"
  '@type': string; // e.g. "Class"
  title: string;
  supportedProperty: HydraSupportedProperty[];
  /** State machine metadata from nubitio/workflow-bundle. */
  'x-workflow'?: WorkflowSchema;
  /** Auto-numbering metadata from nubitio/sequence-bundle. */
  'x-sequence'?: SequenceSchema;
  /**
   * Class-level UI hints injected by TranslatedDocumentationNormalizer from
   * the ApiResource's extraProperties['x-crud']['formLayout']. Mirrors
   * @nubitio/crud's FormLayout shape.
   */
  'x-crud-layout'?: FormLayout;
  /** Embedded line collections declared on parent document resources. */
  'x-embedded-lines'?: EmbeddedLinesSchema[];
  /** Document issuing declared by `#[Printable]` (nubitio/admin-bundle). */
  'x-printable'?: PrintableSchema;
  /** Spreadsheet import declared by `#[Importable]` (nubitio/admin-bundle). */
  'x-importable'?: ImportableSchema;
  /** How the resource expects to be paginated once it is large. */
  'x-grid-scale'?: GridScaleSchema;
  /**
   * Hydra search template describing server-side filterable query params.
   * Present on collection operations in API Platform JSON-LD responses.
   */
  'hydra:search'?: HydraSearchTemplate;
  /**
   * Supported HTTP operations for this class, e.g. GET, POST, PUT, PATCH, DELETE.
   * Used to infer canAdd / canEdit / canDelete permissions without manual config.
   *
   * Wire format (confirmed from /api/docs.jsonld): compact key `supportedOperation`
   * (no `hydra:` prefix). API Platform compact context strips the namespace prefix.
   */
  supportedOperation?: HydraSupportedOperation[];
}

/** Raw `hydra:IriTemplate` block found inside `hydra:search`. */
export interface HydraSearchTemplate {
  'hydra:mapping'?: HydraIriTemplateMapping[];
}

/** A single entry in `hydra:mapping`. */
export interface HydraIriTemplateMapping {
  /** The resource property this mapping targets, e.g. "name". */
  'hydra:property'?: string;
  /** The URL template variable, e.g. "name" or "order[createdAt]". */
  'hydra:variable'?: string;
  /** Whether this parameter is required. */
  'hydra:required'?: boolean;
}

export interface HydraApiDoc {
  '@context'?: string;
  '@id': string;
  '@type': 'ApiDocumentation' | 'hydra:ApiDocumentation';
  supportedClass: HydraClass[];
}

// ---------------------------------------------------------------------------
// Internal normalized types (used by mapper and ResourceSchema)
// ---------------------------------------------------------------------------

/** Normalized field descriptor derived from a HydraSupportedProperty */
export interface HydraFieldSchema {
  name: string;
  range?: string; // from property.range — e.g. "xmls:string", "#Company"
  propertyType: string; // from property["@type"] — "rdf:Property" | "Link"
  required: boolean;
  readable: boolean;
  writeable: boolean;
  /**
   * Human-readable label from `hydra:title` on the property descriptor.
   * When present and non-empty, the mapper uses this instead of the
   * auto-capitalised property name.
   */
  'hydra:title'?: string;
  /**
   * UI CRUD hints forwarded from `x-crud` on the raw `HydraSupportedProperty`.
   * When present, these values override inferred field properties in the mapper.
   */
  crudHints?: CrudHints;
  /** Allowed values (renders as a select). From `enum` on the supported property. */
  enumOptions?: Array<string | number>;
  /**
   * True when the property is a to-many relation (Doctrine ManyToMany /
   * OneToMany) rather than a single reference. Two independent Hydra signals
   * feed this, checked with OR since different API Platform configurations
   * emit different ones: the collection-range array wrapper (see
   * {@link isCollectionRange}), or `propertyType === 'Link'` — confirmed
   * empirically to be exactly the to-many properties in at least one real
   * deployment, where `range` alone is an unchanged plain string identical to
   * a to-one relation's and carries no cardinality information at all. Rule 8
   * in {@link mapHydraSchemaToFields} uses this to render a multi-select
   * control instead of a single picker.
   */
  isCollection?: boolean;
}

/**
 * A single entry from a Hydra `hydra:search` / `hydra:mapping` block.
 * Describes a query parameter accepted by the server for filtering.
 */
export interface HydraSearchMapping {
  /** The resource property name this filter applies to (e.g. "name", "status"). */
  property: string;
  /** The URL query parameter variable (e.g. "name", "order[createdAt]"). */
  variable: string;
  /** Whether the parameter is required by the server. */
  required: boolean;
}

/** Normalized resource descriptor derived from a HydraClass */
export interface HydraResourceSchema {
  className: string; // e.g. "Branch"
  apiUrl: string; // e.g. "/api/branches"
  fields: HydraFieldSchema[];
  /** Backend-declared form layout (sections/tabs), when published. */
  formLayout?: FormLayout;
  /**
   * Filters discoverable from `hydra:search.hydra:mapping` on the collection
   * operation. Absent/empty means no server-side filter info was found.
   */
  searchMappings?: HydraSearchMapping[];
  /**
   * HTTP methods supported by this resource class, uppercased.
   * e.g. ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].
   * Derived from `supportedOperation` (compact wire key) in the Hydra API doc.
   * Empty array means no operation info was found (fall back to platform defaults).
   */
  supportedOperations?: string[];
  /** Workflow transitions for auto row actions (nubitio/workflow-bundle). */
  workflow?: WorkflowSchema;
  /** Server-allocated sequence field (nubitio/sequence-bundle). */
  sequence?: SequenceSchema;
  /** Embedded line collections (nubitio/admin-bundle). */
  embeddedLines?: EmbeddedLinesSchema[];
  /** The resource can be issued as a document. */
  printable?: PrintableSchema;
  /** The resource can be loaded from a spreadsheet. */
  importable?: ImportableSchema;
  /** How the resource expects to be paginated once it is large. */
  gridScale?: GridScaleSchema;
}

/**
 * How a resource expects to be read once it has grown.
 *
 * Every grid is small on the day it ships. The ones that stop working are the
 * ones nobody decided anything about, so the backend states the decision and
 * the client follows it rather than paginating the way it always has.
 */
export interface GridScaleSchema {
  /**
   * `cursor` is a promise the client has to keep: advance by following the
   * server's next link, and do not re-sort. `page` is ordinary offset paging.
   */
  mode: 'cursor' | 'page';
  cursorField: string | null;
  cursorDirection: 'ASC' | 'DESC';
  /** False means the total is an estimate or absent; never render it as precise. */
  exactCount: boolean;
  /** Rows above which the server queues an export instead of streaming it. */
  inlineExportLimit: number;
  /** Fields the server will accept a sort on. Null means any. */
  sortableFields: string[] | null;
}

/**
 * What the backend publishes for a printable resource.
 *
 * The URLs are absolute templates rather than a base the client assembles: a
 * client that builds the path itself will eventually build it differently from
 * the server.
 */
export interface PrintableSchema {
  /** Translation key or literal for the print action. */
  title: string;
  paper: string;
  orientation: 'portrait' | 'landscape';
  /** False for documents a jurisdiction forbids reissuing. */
  allowReissue: boolean;
  numberProperty: string | null;
  /** POST here to issue, GET for the history. `{id}` is the record's identifier. */
  issueUrl: string;
  historyUrl: string;
}

/** What the backend publishes for an importable resource. */
export interface ImportableSchema {
  fields: string[];
  required: string[];
  /** Fields identifying an existing row. Empty means a re-run duplicates. */
  naturalKey: string[];
  maxRows: number;
  uploadUrl: string;
  /**
   * Always true today, and stated rather than implied: a client must not offer
   * an "import now" button that skips the review step.
   */
  requiresReview: boolean;
}

// ---------------------------------------------------------------------------
// Raw OpenAPI 3.1 shapes (from /api/docs.json)
// ---------------------------------------------------------------------------

export interface OpenApiProperty {
  type?: string;
  format?: string;
  readOnly?: boolean;
  writeOnly?: boolean;
  enum?: string[];
}

export interface OpenApiSchema {
  properties?: Record<string, OpenApiProperty>;
  required?: string[];
}

export interface OpenApiDoc {
  openapi: string; // "3.x.x"
  components: {
    schemas: Record<string, OpenApiSchema>;
  };
}

// ---------------------------------------------------------------------------
// Discriminated union for the API discovery result
// ---------------------------------------------------------------------------

/**
 * Map of entrypoint property name → real collection href, read from the API
 * entrypoint document (`GET /api` → `{ "salesDocument": "/api/sales-documents", … }`).
 * This is the canonical source for resource URLs: when present it overrides
 * the dash-case + pluralize heuristic, which cannot know the backend's path
 * generator or handle irregular plurals.
 */
export type HydraEntrypointHrefs = Record<string, string>;

export type ApiDoc =
  | { format: 'hydra'; doc: HydraApiDoc; entrypointHrefs?: HydraEntrypointHrefs }
  | { format: 'openapi'; doc: OpenApiDoc };
