import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTransactions1796549971369 implements MigrationInterface {
  name = 'CreateTransactions1796549971369';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "transactions" ("id" uuid NOT NULL, "wallet_id" uuid NOT NULL, "type" character varying(20) NOT NULL, "status" character varying(20) NOT NULL, "amount_kobo" bigint NOT NULL, "fee_kobo" bigint NOT NULL DEFAULT '0', "journal_entry_id" uuid, "counterparty_wallet_id" uuid, "reference" character varying(12) NOT NULL, "note" character varying(140), "created_at" TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_transactions_status" CHECK ("status" IN ('pending', 'succeeded', 'failed')), CONSTRAINT "CHK_transactions_type" CHECK ("type" IN ('funding', 'transfer_out', 'transfer_in', 'withdrawal')), CONSTRAINT "CHK_transactions_fee_not_negative" CHECK ("fee_kobo" >= 0), CONSTRAINT "CHK_transactions_amount_positive" CHECK ("amount_kobo" > 0), CONSTRAINT "PK_a219afd8dd77ed80f5a862f1db9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_transactions_journal_entry_id" ON "transactions" ("journal_entry_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_transactions_reference" ON "transactions" ("reference") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_transactions_wallet_id_created_at_id" ON "transactions" ("wallet_id", "created_at", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_0b171330be0cb621f8d73b87a9e" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_7025a8233d93fae290264993a9a" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_e09d60085b30d46056a04bba0b8" FOREIGN KEY ("counterparty_wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_e09d60085b30d46056a04bba0b8"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_7025a8233d93fae290264993a9a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_0b171330be0cb621f8d73b87a9e"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_transactions_wallet_id_created_at_id"`,
    );
    await queryRunner.query(`DROP INDEX "public"."UQ_transactions_reference"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_transactions_journal_entry_id"`,
    );
    await queryRunner.query(`DROP TABLE "transactions"`);
  }
}
