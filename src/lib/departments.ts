import registry from "@/config/departments.json";

export interface NodalAccountConfig {
  id: string;
  username: string;
  password: string;
  officerName: string;
  designation: string;
  office: string;
}

export interface DepartmentConfig {
  id: string;
  name: string;
  fullName: string;
  shortCode: string;
  aliases: string[];
  officerName: string;
  designation: string;
  username: string;
  password: string;
}

export const NODAL_ACCOUNTS: NodalAccountConfig[] = registry.nodalOfficers;
export const DEPARTMENTS: DepartmentConfig[] = registry.departments;

const DEPT_BY_ID = new Map<string, DepartmentConfig>(
  DEPARTMENTS.map((d) => [d.id, d]),
);

export function getDepartmentById(id: string | null | undefined): DepartmentConfig | null {
  if (!id) return null;
  return DEPT_BY_ID.get(id) ?? null;
}

/**
 * Maps any free-text department name extracted from a court judgment
 * to a canonical Karnataka department ID in src/config/departments.json.
 * Returns "unassigned" if no registered department matches.
 */
export function resolveDepartmentId(rawDepartment: string | null | undefined): string {
  const raw = (rawDepartment || "").trim().toLowerCase();
  if (!raw || raw === "unspecified" || raw === "other") {
    return "unassigned";
  }

  for (const dept of DEPARTMENTS) {
    if (
      raw === dept.id.toLowerCase() ||
      raw === dept.name.toLowerCase() ||
      raw === dept.fullName.toLowerCase() ||
      raw === dept.shortCode.toLowerCase()
    ) {
      return dept.id;
    }
  }

  for (const dept of DEPARTMENTS) {
    if (
      raw.includes(dept.name.toLowerCase()) ||
      dept.aliases.some((alias) => {
        const cleanAlias = alias.trim().toLowerCase();
        if (!cleanAlias) return false;
        if (cleanAlias.length <= 4) {
          const escaped = cleanAlias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          return new RegExp(`\\b${escaped}\\b`, "i").test(raw);
        }
        return raw.includes(cleanAlias);
      })
    ) {
      return dept.id;
    }
  }

  return "unassigned";
}

export function getDepartmentDisplayName(
  departmentId: string | null | undefined,
  fallbackRaw?: string | null,
): string {
  const dept = getDepartmentById(departmentId);
  if (dept) return dept.name;
  return fallbackRaw || "Unspecified Department";
}

export function authenticateNodalOfficer(
  username: string,
  password: string,
): NodalAccountConfig | null {
  const cleanUser = username.trim().toLowerCase();
  return (
    NODAL_ACCOUNTS.find(
      (acct) => acct.username.toLowerCase() === cleanUser && acct.password === password,
    ) ?? null
  );
}

export function authenticateDepartmentOfficer(
  username: string,
  password: string,
  departmentId?: string,
): DepartmentConfig | null {
  const cleanUser = username.trim().toLowerCase();
  return (
    DEPARTMENTS.find((dept) => {
      if (departmentId && dept.id !== departmentId) return false;
      return dept.username.toLowerCase() === cleanUser && dept.password === password;
    }) ?? null
  );
}
