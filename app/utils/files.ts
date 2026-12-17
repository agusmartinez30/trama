export function withFiles(fields: Record<string, unknown>, files: File[]) {
  if (!files.length) return { ...fields }
  const data = new FormData()
  data.append('fields', JSON.stringify(fields))
  for (const file of files) data.append('files', file, file.name)
  return data
}
