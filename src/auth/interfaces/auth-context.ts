// What the JWT guard attaches to the request. Every authorised query takes its userId from here,
// never from a request body or a tool argument.
export interface AuthContext {
  userId: string;
  sessionId: string;
}

export interface AccessTokenPayload {
  sub: string;
  sid: string;
}

export interface ClientContext {
  deviceName?: string | null;
  deviceType?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}
