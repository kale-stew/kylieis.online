export function assertPreviewsDisabled(subdomain: unknown): void
export function newestVersionId(versions: unknown): string
export function verifyDraftGate(options: {
  name: string
  versionId: string
  postPath: string
  assetPath: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}): Promise<void>
