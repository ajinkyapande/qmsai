import { toNextJsHandler } from "better-auth/next-js";
import { qms } from "../../../../lib/server";

export const { GET, POST } = toNextJsHandler(qms().auth);
