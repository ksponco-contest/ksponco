import { connect } from "@tursodatabase/serverless";
import { seedRemoteIfEmpty } from "../../src/server/community/seed.ts";
import { TURSO_SCHEMA } from "../../src/server/community/turso-schema.ts";
import {
  communityFromTurso,
  resolveTursoConfig,
} from "../../src/server/community/turso.ts";

const config = resolveTursoConfig();
if (!config) throw new Error("Turso 환경변수를 설정한 뒤 다시 실행해주세요.");

const connection = connect(config);
try {
  await connection.batch([...TURSO_SCHEMA], "immediate");
  const seeded = await seedRemoteIfEmpty(communityFromTurso(connection));
  console.info(`Turso 커뮤니티 DB 준비 완료${seeded ? " (예시 글 생성)" : ""}`);
} finally {
  await connection.close();
}
