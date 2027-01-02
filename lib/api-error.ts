export class ApiError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function apiErrorResponse(caught: unknown) {
  if (caught instanceof ApiError) {
    return Response.json({ error: caught.message }, { status: caught.status });
  }
  return Response.json({ error: 'The request could not be completed.' }, { status: 500 });
}
