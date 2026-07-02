import { MigrationInterface, QueryRunner } from 'typeorm';

export class IndexTaskQueryColumns1783010379668 implements MigrationInterface {
  name = 'IndexTaskQueryColumns1783010379668';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tasks" ALTER COLUMN "version" SET DEFAULT 1`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_801a5082cea23eabfc9abac7df" ON "task_events" ("taskId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_6086c8dafbae729a930c04d865" ON "tasks" ("status") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_90bc62e96b48a437a78593f78f" ON "tasks" ("creatorId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_9a16d2c86252529f622fa53f1e" ON "tasks" ("assigneeId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_0a76bd6281e5e8d7d4c0855c85" ON "assignment_notifications" ("taskId") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_0a76bd6281e5e8d7d4c0855c85"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_9a16d2c86252529f622fa53f1e"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_90bc62e96b48a437a78593f78f"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_6086c8dafbae729a930c04d865"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_801a5082cea23eabfc9abac7df"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ALTER COLUMN "version" DROP DEFAULT`,
    );
  }
}
