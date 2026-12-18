/** The API closed a kept-alive connection just as it was being reused: nothing was answered, so a
 * reading request may be sent once more. Node's fetch reports it as a TypeError with the socket code. */
export function isClosedConnection(error: unknown): boolean {
  const cause = (error as { cause?: { code?: string } } | null)?.cause;
  return (
    error instanceof TypeError &&
    (cause?.code === "UND_ERR_SOCKET" || cause?.code === "ECONNRESET")
  );
}
