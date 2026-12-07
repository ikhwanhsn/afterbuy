import "server-only";
import { getDb } from "@afterbuy/core/db";
import { env } from "./env";

export const db = () => getDb(env().DATABASE_URL);
