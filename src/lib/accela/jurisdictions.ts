export interface AccelaModule {
  name: string;        // display name e.g. "Electrical"
  moduleKey: string;   // URL param e.g. "Electrical"
  searchUrl: string;   // full search URL for this module
}

export interface JurisdictionConfig {
  id: string;
  name: string;
  state: string;
  portalUrl: string;
  searchUrl: string;
  modules: AccelaModule[]; // all modules to scrape
  hasQuadrant: boolean; // NE/NW/SE/SW directional dropdown
  hasDateRange: boolean; // start/end date fields
  nextPageSelector: string; // CSS selector for the Next page link
  resultsTableSelector: string; // CSS selector for the results table
  columnMap: {
    filedDate: number;
    recordNumber: number;
    recordType: number;
    description: number;
    permitName: number;
    status: number;
    address: number;
    issuedDate: number; // -1 if not available in results table
  };
}

export const JURISDICTIONS: Record<string, JurisdictionConfig> = {
  ATLANTA_GA: {
    id: "ATLANTA_GA",
    name: "City of Atlanta",
    state: "GA",
    portalUrl: "https://aca-prod.accela.com/ATLANTA_GA",
    searchUrl:
      "https://aca-prod.accela.com/ATLANTA_GA/Cap/CapHome.aspx?module=Building&customglobalsearch=true",
    modules: [
      {
        name: "Building",
        moduleKey: "Building",
        searchUrl:
          "https://aca-prod.accela.com/ATLANTA_GA/Cap/CapHome.aspx?module=Building&customglobalsearch=true",
      },
      // Electrical, Plumbing, Mechanical, Fire temporarily disabled
      // Re-enable after implementing retry logic or Accela API access
    ],
    hasQuadrant: true,
    hasDateRange: true,
    nextPageSelector: "a.aca_pagination_PagerNextStyle",
    resultsTableSelector: "#ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList",
    columnMap: {
      filedDate: 1,
      recordNumber: 2,
      recordType: 3,
      description: 5,
      permitName: 6,
      status: 7,
      address: -1, // not in results table — use normalized input address
      issuedDate: -1, // not in results table
    },
  },

  GWINNETT_GA: {
    id: "GWINNETT_GA",
    name: "Gwinnett County",
    state: "GA",
    portalUrl: "https://aca-prod.accela.com/GWINNETT",
    searchUrl:
      "https://aca-prod.accela.com/GWINNETT/Cap/CapHome.aspx?module=Building",
    modules: [
      {
        name: "Building",
        moduleKey: "Building",
        searchUrl:
          "https://aca-prod.accela.com/GWINNETT/Cap/CapHome.aspx?module=Building",
      },
    ],
    hasQuadrant: false,
    hasDateRange: false,
    nextPageSelector: "a.aca_simple_text", // will match by text content in scraper
    resultsTableSelector: "#ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList",
    columnMap: {
      filedDate: 1,
      recordNumber: 2,
      recordType: 3,
      description: 4, // Project Name
      permitName: 3, // no separate permit name — use record type
      status: 5,
      address: 8,
      issuedDate: -1, // not in results table
    },
  },

  // ---------------------------------------------------------------------------
  // UNVERIFIED — D34a 2026-05-26 batch
  // ---------------------------------------------------------------------------
  // The four configs below are added per the hand-curated inventory in
  // `scripts/discovered-jurisdictions.json`. They are NOT wired into
  // `detectJurisdiction()` or `isZipSupported()` yet — selectors and
  // columnMap indices have not been verified against the live portals.
  // The Gwinnett-style template is used as a starting point because all
  // four are county-level Accela portals (not city-level like Atlanta).
  //
  // Before enabling any of these in production:
  //   1. Run a real scrape against a known address in the county.
  //   2. Compare the parsed permit fields to what the portal shows in
  //      the browser. Adjust columnMap indices and selectors as needed.
  //   3. Add a golden-set fixture for the county per the eval rule.
  //   4. Only then wire detectJurisdiction() / isZipSupported().
  // ---------------------------------------------------------------------------

  FULTON_GA: {
    id: "FULTON_GA",
    name: "Fulton County",
    state: "GA",
    portalUrl: "https://aca-prod.accela.com/fulton",
    searchUrl:
      "https://aca-prod.accela.com/fulton/Cap/CapHome.aspx?module=Building",
    modules: [
      {
        name: "Building",
        moduleKey: "Building",
        searchUrl:
          "https://aca-prod.accela.com/fulton/Cap/CapHome.aspx?module=Building",
      },
    ],
    hasQuadrant: false, // unverified
    hasDateRange: false, // unverified
    nextPageSelector: "a.aca_simple_text",
    resultsTableSelector: "#ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList",
    // columnMap copied from Gwinnett as a best-guess template; verify before
    // routing real traffic here.
    columnMap: {
      filedDate: 1,
      recordNumber: 2,
      recordType: 3,
      description: 4,
      permitName: 3,
      status: 5,
      address: 8,
      issuedDate: -1,
    },
  },

  HALL_GA: {
    id: "HALL_GA",
    name: "Hall County",
    state: "GA",
    portalUrl: "https://aca-prod.accela.com/HALLCO",
    searchUrl:
      "https://aca-prod.accela.com/HALLCO/Cap/CapHome.aspx?module=Building",
    modules: [
      {
        name: "Building",
        moduleKey: "Building",
        searchUrl:
          "https://aca-prod.accela.com/HALLCO/Cap/CapHome.aspx?module=Building",
      },
    ],
    hasQuadrant: false,
    hasDateRange: false,
    nextPageSelector: "a.aca_simple_text",
    resultsTableSelector: "#ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList",
    columnMap: {
      filedDate: 1,
      recordNumber: 2,
      recordType: 3,
      description: 4,
      permitName: 3,
      status: 5,
      address: 8,
      issuedDate: -1,
    },
  },

  COWETA_GA: {
    id: "COWETA_GA",
    name: "Coweta County",
    state: "GA",
    portalUrl: "https://aca-prod.accela.com/COWETA",
    searchUrl:
      "https://aca-prod.accela.com/COWETA/Cap/CapHome.aspx?module=Building",
    modules: [
      {
        name: "Building",
        moduleKey: "Building",
        searchUrl:
          "https://aca-prod.accela.com/COWETA/Cap/CapHome.aspx?module=Building",
      },
    ],
    hasQuadrant: false,
    hasDateRange: false,
    nextPageSelector: "a.aca_simple_text",
    resultsTableSelector: "#ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList",
    columnMap: {
      filedDate: 1,
      recordNumber: 2,
      recordType: 3,
      description: 4,
      permitName: 3,
      status: 5,
      address: 8,
      issuedDate: -1,
    },
  },

  // COBB_GA is Accela ACA but self-hosted at cobbca.cobbcounty.gov (not
  // aca-prod.accela.com). The search URL path is best-guessed based on the
  // standard Accela self-hosted layout — verify before enabling.
  COBB_GA: {
    id: "COBB_GA",
    name: "Cobb County",
    state: "GA",
    portalUrl: "https://cobbca.cobbcounty.gov",
    searchUrl:
      "https://cobbca.cobbcounty.gov/Cap/CapHome.aspx?module=Building",
    modules: [
      {
        name: "Building",
        moduleKey: "Building",
        searchUrl:
          "https://cobbca.cobbcounty.gov/Cap/CapHome.aspx?module=Building",
      },
    ],
    hasQuadrant: false,
    hasDateRange: false,
    nextPageSelector: "a.aca_simple_text",
    resultsTableSelector: "#ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList",
    columnMap: {
      filedDate: 1,
      recordNumber: 2,
      recordType: 3,
      description: 4,
      permitName: 3,
      status: 5,
      address: 8,
      issuedDate: -1,
    },
  },
};

export function getJurisdiction(id: string): JurisdictionConfig {
  const j = JURISDICTIONS[id];
  if (!j) throw new Error(`Unknown jurisdiction: ${id}`);
  return j;
}

/**
 * Detect jurisdiction from a normalized address.
 * Currently detects Atlanta city limits vs Gwinnett County by zip code.
 * Expand this as more jurisdictions are added.
 */
export function detectJurisdiction(normalizedAddress: string): string {
  const upper = normalizedAddress.toUpperCase();

  // Gwinnett County zip codes
  const gwinnettZips = [
    "30004", "30005", "30017", "30019", "30024", "30040", "30041",
    "30043", "30044", "30045", "30046", "30047", "30052", "30078",
    "30084", "30087", "30092", "30093", "30096", "30097",
  ];

  // Atlanta city zip codes
  const atlantaZips = [
    "30301", "30302", "30303", "30304", "30305", "30306", "30307",
    "30308", "30309", "30310", "30311", "30312", "30313", "30314",
    "30315", "30316", "30317", "30318", "30319", "30324", "30326",
    "30327", "30328", "30329", "30331", "30332", "30334", "30336",
    "30338", "30339", "30340", "30341", "30342", "30344", "30345",
    "30346", "30349", "30350", "30354", "30360", "30363", "30368",
  ];

  // Check for zip code in address
  const zipMatch = upper.match(/\b(\d{5})\b/);
  if (zipMatch) {
    const zip = zipMatch[1];
    if (gwinnettZips.includes(zip)) return "GWINNETT_GA";
    if (atlantaZips.includes(zip)) return "ATLANTA_GA";
  }

  // Zip codes shared between Atlanta and unincorporated areas
  // These may have permits in either jurisdiction
  const borderZips = ["30305", "30319", "30324", "30329", "30338", "30340", "30341", "30342", "30345", "30350"];
  if (zipMatch && borderZips.includes(zipMatch[1])) {
    console.warn(`[jurisdictions] Zip ${zipMatch[1]} is near Atlanta/county border — defaulting to Atlanta but permits may be in county jurisdiction`);
  }

  // Default to Atlanta if no zip or unrecognized
  return "ATLANTA_GA";
}

/**
 * Check if a zip code is explicitly supported by any jurisdiction.
 * Returns false for unrecognized zips that would fall through to the default.
 */
export function isZipSupported(address: string): boolean {
  const zipMatch = address.match(/\b(\d{5})\b/);
  if (!zipMatch) return true; // No zip — allow through (we'll try Atlanta)

  const gwinnettZips = [
    "30004", "30005", "30017", "30019", "30024", "30040", "30041",
    "30043", "30044", "30045", "30046", "30047", "30052", "30078",
    "30084", "30087", "30092", "30093", "30096", "30097",
  ];
  const atlantaZips = [
    "30301", "30302", "30303", "30304", "30305", "30306", "30307",
    "30308", "30309", "30310", "30311", "30312", "30313", "30314",
    "30315", "30316", "30317", "30318", "30319", "30324", "30326",
    "30327", "30328", "30329", "30331", "30332", "30334", "30336",
    "30338", "30339", "30340", "30341", "30342", "30344", "30345",
    "30346", "30349", "30350", "30354", "30360", "30363", "30368",
  ];

  const zip = zipMatch[1];
  return gwinnettZips.includes(zip) || atlantaZips.includes(zip);
}
