import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTasks1782921215185 implements MigrationInterface {
  name = 'CreateTasks1782921215185';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."task_events_type_enum" AS ENUM('CREATED', 'ASSIGNED', 'REASSIGNED', 'STATUS_CHANGED', 'COMPLETED', 'REOPENED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."task_events_fromstatus_enum" AS ENUM('UNASSIGNED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."task_events_tostatus_enum" AS ENUM('UNASSIGNED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "task_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "taskId" uuid NOT NULL, "actorId" uuid NOT NULL, "type" "public"."task_events_type_enum" NOT NULL, "fromStatus" "public"."task_events_fromstatus_enum", "toStatus" "public"."task_events_tostatus_enum", "fromAssigneeId" uuid, "toAssigneeId" uuid, "metadata" jsonb, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_5ad150da47d65e2346ff40169cd" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."tasks_status_enum" AS ENUM('UNASSIGNED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "tasks" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "title" character varying(120) NOT NULL, "description" text, "status" "public"."tasks_status_enum" NOT NULL DEFAULT 'UNASSIGNED', "creatorId" uuid NOT NULL, "assigneeId" uuid, "assignedAt" TIMESTAMP WITH TIME ZONE, "completedAt" TIMESTAMP WITH TIME ZONE, "version" integer NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_8d12ff38fcc62aaba2cab748772" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "task_events" ADD CONSTRAINT "FK_801a5082cea23eabfc9abac7dfd" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "task_events" ADD CONSTRAINT "FK_15b050893752b0384b182d460a1" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD CONSTRAINT "FK_90bc62e96b48a437a78593f78f0" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" ADD CONSTRAINT "FK_9a16d2c86252529f622fa53f1e3" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT "FK_9a16d2c86252529f622fa53f1e3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT "FK_90bc62e96b48a437a78593f78f0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "task_events" DROP CONSTRAINT "FK_15b050893752b0384b182d460a1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "task_events" DROP CONSTRAINT "FK_801a5082cea23eabfc9abac7dfd"`,
    );
    await queryRunner.query(`DROP TABLE "tasks"`);
    await queryRunner.query(`DROP TYPE "public"."tasks_status_enum"`);
    await queryRunner.query(`DROP TABLE "task_events"`);
    await queryRunner.query(`DROP TYPE "public"."task_events_tostatus_enum"`);
    await queryRunner.query(`DROP TYPE "public"."task_events_fromstatus_enum"`);
    await queryRunner.query(`DROP TYPE "public"."task_events_type_enum"`);
  }
}
