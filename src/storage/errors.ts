export class StorageError extends Error {
  readonly causeError: unknown

  constructor(message: string, causeError?: unknown) {
    super(message)
    this.name = 'StorageError'
    this.causeError = causeError
  }
}

export function toStorageError(error: unknown, fallback: string): StorageError {
  if (error instanceof StorageError) {
    return error
  }

  return new StorageError(fallback, error)
}
