// What a company store's Products screen needs to know about the catalog it reads (0.7.3 spec §4.1).
// Absent for a standalone store, whose catalog is its own.

export type StoreCatalog = {
  /** The company whose catalog this store reads: "Set by {company}", "Assigned by {company}". */
  company: string;
  /** The person holds `company.catalog` for it, so the product's details are theirs to edit from here. */
  canEditCatalog: boolean;
};
