import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAssignmentNotifications1782923993742 implements MigrationInterface {
  name = 'CreateAssignmentNotifications1782923993742';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."assignment_notifications_status_enum" AS ENUM('PENDING', 'SENT', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "assignment_notifications" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "taskId" uuid NOT NULL, "assigneeId" uuid NOT NULL, "recipientEmail" character varying NOT NULL, "status" "public"."assignment_notifications_status_enum" NOT NULL DEFAULT 'PENDING', "providerMessageId" character varying, "failureReason" text, "sentAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_a43c7148700c5d8065c457cebf1" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "assignment_notifications" ADD CONSTRAINT "FK_0a76bd6281e5e8d7d4c0855c859" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "assignment_notifications" ADD CONSTRAINT "FK_4d8cd6fe86a901069f456f7f265" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "assignment_notifications" DROP CONSTRAINT "FK_4d8cd6fe86a901069f456f7f265"`,
    );
    await queryRunner.query(
      `ALTER TABLE "assignment_notifications" DROP CONSTRAINT "FK_0a76bd6281e5e8d7d4c0855c859"`,
    );
    await queryRunner.query(`DROP TABLE "assignment_notifications"`);
    await queryRunner.query(
      `DROP TYPE "public"."assignment_notifications_status_enum"`,
    );
  }
}
