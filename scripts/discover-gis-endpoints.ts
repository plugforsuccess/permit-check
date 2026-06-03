/**
 * GIS Discovery Bot — probes Esri ArcGIS REST endpoints for GA jurisdictions
 * and reports which layers expose permits / parcels, their field names,
 * pagination support, and live record counts.
 *
 * WHY THIS IS A SCRIPT, NOT AN EDGE FUNCTION:
 * This is a one-off reconnaissance tool to map real-world endpoints before we
 * wire a `lib/gis/` client into the agent path. It lives in /scripts (excluded
 * from tsconfig) alongside discover-jurisdictions.ts and verify-selectors.ts.
 *
 * NETWORK NOTE: county GIS hosts are NOT reachable from a restricted Claude
 * Code on the web environment (egress is allowlisted). Run this where outbound
 * HTTP is open — your laptop, or an environment whose network policy permits
 * these hosts. See https://code.claude.com/docs/en/claude-code-on-the-web
 *
 * Usage:  npx tsx scripts/discover-gis-endpoints.ts
 * Output: scripts/discovered-gis-endpoints.json
 */

import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// Seed targets — REAL endpoints surfaced via web search (June 2026).
// These are LEADS, not verified. The probe confirms what each actually serves.
// A target can be:
//   - a services directory  (.../rest/services            )
//   - a folder              (.../rest/services/<Folder>    )
//   - a FeatureServer       (.../FeatureServer  or /MapServer)
// The probe recurses into directories/folders and enumerates layers.
// ---------------------------------------------------------------------------
const TARGETS: { jurisdiction: string; url: string; note: string }[] = [
  {
    jurisdiction: "DEKALB_GA",
    url: "https://dcgis.dekalbcountyga.gov/hosted/rest/services",
    note: "Hosted services dir. Confirmed parcels svc: PropertyAppraisal/Parcels_IASWorld/FeatureServer. Permits likely under a Planning/Permits svc — recurse and confirm.",
  },
  {
    jurisdiction: "DEKALB_GA",
    url: "https://dcgis.dekalbcountyga.gov/hosted/rest/services/PropertyAppraisal/Parcels_IASWorld/FeatureServer",
    note: "Known parcel FeatureServer (high confidence). Expect parcel_id + address fields.",
  },
  {
    jurisdiction: "FULTON_GA",
    url: "https://gisdata.fultoncountyga.gov",
    note: "ArcGIS Hub (COSS org). Tax parcels dataset id e581a072dca9442e884d3682bff03484_0. Hub-hosted layers usually live on a services*.arcgis.com/<org>/arcgis/rest/services root — resolve via the Hub dataset API (see resolveHubOrg note below) if this host has no /rest/services.",
  },
  {
    jurisdiction: "COBB_GA",
    url: "https://geo-cobbcountyga.opendata.arcgis.com",
    note: "ArcGIS Hub open data. Parcels dataset id 1215e7ba54144ef59c873a0ea2941ec1_0. Resolve hosted service root via Hub dataset API.",
  },
  // Add HALL_GA, COWETA_GA, GWINNETT_GA, ATLANTA_GA REST roots here as found.
];

// Layer name keywords used to classify what a layer is worth to us.
const PERMIT_KEYWORDS = ["permit", "building", "planning", "construction", "case", "application"];
const PARCEL_KEYWORDS = ["parcel", "tax", "cadastr", "property", "iasworld"];

const REQUEST_TIMEOUT_MS = 20_000;
const OUTPUT = path.join(__dirname, "discovered-gis-endpoints.json");

interface FieldInfo {
  name: string;
  type: string;
  alias?: string;
}

interface LayerReport {
  serviceUrl: string;
  layerId: number;
  name: string;
  classification: "permits" | "parcels" | "other";
  geometryType: string | null;
  maxRecordCount: number | null;
  supportsPagination: boolean | null;
  recordCount: number | null;
  fields: FieldInfo[];
  error?: string;
}

interface TargetReport {
  jurisdiction: string;
  url: string;
  note: string;
  reachable: boolean;
  servicesFound: string[];
  layers: LayerReport[];
  error?: string;
}

/** Fetch JSON with a timeout. Never throws — returns null on any failure. */
async function getJson(url: string): Promise<unknown | null> {
  const u = url.includes("?") ? `${url}&f=json` : `${url}?f=json`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(u, {
      signal: controller.signal,
      headers: {
        // Some gov ArcGIS instances 403 non-browser agents; present a plain UA.
        "User-Agent": "Mozilla/5.0 (compatible; PermitCheck-GIS-Discovery/1.0)",
        Accept: "application/json",
      },
    });
    if (!res.ok) {
      console.error(`  [http ${res.status}] ${u}`);
      return null;
    }
    return (await res.json()) as unknown;
  } catch (err) {
    console.error(`  [fetch failed] ${u} :: ${(err as Error).message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function classify(name: string): LayerReport["classification"] {
  const n = name.toLowerCase();
  if (PERMIT_KEYWORDS.some((k) => n.includes(k))) return "permits";
  if (PARCEL_KEYWORDS.some((k) => n.includes(k))) return "parcels";
  return "other";
}

/** Probe one FeatureServer/MapServer: enumerate layers, capture metadata + count. */
async function probeService(serviceUrl: string): Promise<LayerReport[]> {
  const out: LayerReport[] = [];
  const svc = await getJson(serviceUrl);
  if (!svc || typeof svc !== "object") return out;

  const layers = (svc as { layers?: { id: number; name: string }[] }).layers ?? [];
  if (layers.length === 0) {
    console.error(`  [no layers] ${serviceUrl}`);
  }

  for (const layer of layers) {
    const layerUrl = `${serviceUrl}/${layer.id}`;
    const meta = (await getJson(layerUrl)) as
      | {
          name?: string;
          geometryType?: string;
          maxRecordCount?: number;
          advancedQueryCapabilities?: { supportsPagination?: boolean };
          fields?: { name: string; type: string; alias?: string }[];
        }
      | null;

    const report: LayerReport = {
      serviceUrl,
      layerId: layer.id,
      name: meta?.name ?? layer.name,
      classification: classify(meta?.name ?? layer.name),
      geometryType: meta?.geometryType ?? null,
      maxRecordCount: meta?.maxRecordCount ?? null,
      supportsPagination: meta?.advancedQueryCapabilities?.supportsPagination ?? null,
      recordCount: null,
      fields: (meta?.fields ?? []).map((f) => ({ name: f.name, type: f.type, alias: f.alias })),
    };

    if (!meta) {
      report.error = "layer metadata fetch failed";
      out.push(report);
      continue;
    }

    // Live count — confirms the layer is queryable and shows the data volume.
    const count = (await getJson(`${layerUrl}/query?where=1=1&returnCountOnly=true`)) as
      | { count?: number }
      | null;
    report.recordCount = count?.count ?? null;

    console.error(
      `  [layer ${layer.id}] ${report.name} :: ${report.classification} :: ` +
        `${report.recordCount ?? "?"} rows :: pagination=${report.supportsPagination}`,
    );
    out.push(report);
  }

  return out;
}

/** Probe a target URL: handle services-dir, folder, or service shapes. */
async function probeTarget(target: (typeof TARGETS)[number]): Promise<TargetReport> {
  console.error(`\n=== ${target.jurisdiction} :: ${target.url}`);
  const report: TargetReport = {
    jurisdiction: target.jurisdiction,
    url: target.url,
    note: target.note,
    reachable: false,
    servicesFound: [],
    layers: [],
  };

  const root = await getJson(target.url);
  if (!root || typeof root !== "object") {
    report.error = "unreachable or non-JSON (may be a Hub landing page, not a REST root)";
    return report;
  }
  report.reachable = true;

  const obj = root as {
    services?: { name: string; type: string }[];
    folders?: string[];
    layers?: unknown[];
  };

  // Case A: this URL is itself a FeatureServer/MapServer (has `layers`).
  if (Array.isArray(obj.layers)) {
    report.servicesFound.push(target.url);
    report.layers.push(...(await probeService(target.url)));
    return report;
  }

  // Case B: services directory or folder — enumerate services (one level of
  // folders deep; extend if a jurisdiction nests deeper).
  const base = target.url.replace(/\/$/, "");
  const services = obj.services ?? [];
  for (const s of services) {
    const svcUrl = `${base.split("/rest/services")[0]}/rest/services/${s.name}/${s.type}`;
    report.servicesFound.push(svcUrl);
    report.layers.push(...(await probeService(svcUrl)));
  }
  for (const folder of obj.folders ?? []) {
    const folderJson = (await getJson(`${base}/${folder}`)) as
      | { services?: { name: string; type: string }[] }
      | null;
    for (const s of folderJson?.services ?? []) {
      const svcUrl = `${base.split("/rest/services")[0]}/rest/services/${s.name}/${s.type}`;
      report.servicesFound.push(svcUrl);
      report.layers.push(...(await probeService(svcUrl)));
    }
  }

  return report;
}

async function main() {
  const reports: TargetReport[] = [];
  for (const target of TARGETS) {
    try {
      reports.push(await probeTarget(target));
    } catch (err) {
      // Graceful failure: one bad target must not abort the whole run.
      console.error(`[target crashed] ${target.jurisdiction}: ${(err as Error).message}`);
      reports.push({
        ...target,
        reachable: false,
        servicesFound: [],
        layers: [],
        error: (err as Error).message,
      });
    }
  }

  fs.writeFileSync(OUTPUT, JSON.stringify(reports, null, 2));

  // Summary to stderr so it doesn't pollute the JSON if piped.
  const permitLayers = reports.flatMap((r) =>
    r.layers.filter((l) => l.classification === "permits"),
  );
  const parcelLayers = reports.flatMap((r) =>
    r.layers.filter((l) => l.classification === "parcels"),
  );
  console.error(`\n──────── SUMMARY ────────`);
  console.error(`Targets probed:   ${reports.length}`);
  console.error(`Reachable:        ${reports.filter((r) => r.reachable).length}`);
  console.error(`Permit layers:    ${permitLayers.length}`);
  console.error(`Parcel layers:    ${parcelLayers.length}`);
  console.error(`Full report:      ${OUTPUT}`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
