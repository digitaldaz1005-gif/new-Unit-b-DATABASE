declare module "xlsx" {
  export function read(data: ArrayBuffer, options: { type: "array" }): {
    SheetNames: string[]
    Sheets: Record<string, unknown>
  }
  export const utils: {
    sheet_to_json<T = unknown>(sheet: unknown, options: { header: 1; defval: string }): T[]
  }
}
