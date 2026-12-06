import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateIdempotencyKeys1796569572680 implements MigrationInterface {
  name = 'CreateIdempotencyKeys1796569572680';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "idempotency_keys" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "key" character varying(64) NOT NULL, "domain" character varying(30) NOT NULL, "request_params" jsonb NOT NULL, "recovery_point" character varying(30) NOT NULL, "locked_at" TIMESTAMP WITH TIME ZONE, "response_code" integer, "response_body" jsonb, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_idempotency_keys_recovery_point" CHECK ("recovery_point" IN ('started', 'finished')), CONSTRAINT "CHK_idempotency_keys_domain" CHECK ("domain" IN ('transfers')), CONSTRAINT "PK_8ad20779ad0411107a56e53d0f6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_idempotency_keys_user_id_key_domain" ON "idempotency_keys" ("user_id", "key", "domain") `,
    );
    await queryRunner.query(
      `ALTER TABLE "idempotency_keys" ADD CONSTRAINT "FK_4d2181624ba2d61e76a07175198" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "idempotency_keys" DROP CONSTRAINT "FK_4d2181624ba2d61e76a07175198"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_idempotency_keys_user_id_key_domain"`,
    );
    await queryRunner.query(`DROP TABLE "idempotency_keys"`);
  }
}
