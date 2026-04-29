export function slugifyProjectName(input: string) {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 150);
}

export function assertSafeBranch(branch: string) {
  if (!/^[a-zA-Z0-9._/-]+$/.test(branch) || branch.includes("..")) {
    throw new Error("Branch contains invalid characters.");
  }
}

export function assertSafeRootDirectory(rootDirectory: string) {
  if (rootDirectory.includes("..")) {
    throw new Error("Root directory cannot escape repository root.");
  }
}

export function assertAllowedRepoUrl(repoUrl: string) {
  const allowed = [/github\.com/i, /gitlab\.com/i, /company/i];
  if (!allowed.some((rule) => rule.test(repoUrl))) {
    throw new Error("Repository URL is outside the allowed whitelist.");
  }
}
