import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLedger1796543766489 implements MigrationInterface {
  name = 'CreateLedger1796543766489';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "journal_entries" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "reference" character varying(100) NOT NULL, "kind" character varying(40) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_a70368e64230434457c8d007ab3" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_journal_entries_reference" ON "journal_entries" ("reference") `,
    );
    await queryRunner.query(
      `CREATE TABLE "ledger_accounts" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "type" character varying(20) NOT NULL, "wallet_id" uuid, "code" character varying(64), "normal_balance" character varying(6) NOT NULL, "currency" character(3) NOT NULL DEFAULT 'NGN', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_ledger_accounts_normal_balance" CHECK ("normal_balance" IN ('credit', 'debit')), CONSTRAINT "CHK_ledger_accounts_type" CHECK ("type" IN ('wallet', 'system')), CONSTRAINT "CHK_ledger_accounts_owner" CHECK (("type" = 'wallet' AND "wallet_id" IS NOT NULL AND "code" IS NULL) OR ("type" = 'system' AND "code" IS NOT NULL AND "wallet_id" IS NULL)), CONSTRAINT "PK_62b34396dda564757cf123fff0e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_ledger_accounts_wallet_id" ON "ledger_accounts" ("wallet_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_ledger_accounts_code" ON "ledger_accounts" ("code") `,
    );
    await queryRunner.query(
      `CREATE TABLE "ledger_lines" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "journal_entry_id" uuid NOT NULL, "ledger_account_id" uuid NOT NULL, "direction" character varying(6) NOT NULL, "amount_kobo" bigint NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_ledger_lines_direction" CHECK ("direction" IN ('debit', 'credit')), CONSTRAINT "CHK_ledger_lines_amount_positive" CHECK ("amount_kobo" > 0), CONSTRAINT "PK_ed85ce429975be095b042fa057e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ledger_lines_journal_entry_id" ON "ledger_lines" ("journal_entry_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ledger_lines_ledger_account_id" ON "ledger_lines" ("ledger_account_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "ledger_accounts" ADD CONSTRAINT "FK_ecf3ac4f4d79f99aa40af4fab29" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "ledger_lines" ADD CONSTRAINT "FK_12fc9c7853afc25ab9b0da3d544" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "ledger_lines" ADD CONSTRAINT "FK_993e8648e80761d22f5816c9d13" FOREIGN KEY ("ledger_account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );

    // Hand-written below this line: TypeORM can't express functions, triggers or seed rows.

    // Checked at COMMIT, because lines arrive one INSERT at a time and an entry only balances once all are in.
    // It fires from both tables, so an entry with no lines at all can't commit either.
    await queryRunner.query(`CREATE FUNCTION "ledger_assert_entry_balanced"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  entry_id uuid;
  line_count integer;
  debits numeric;
  credits numeric;
BEGIN
  IF TG_TABLE_NAME = 'journal_entries' THEN
    entry_id := NEW.id;
  ELSE
    entry_id := NEW.journal_entry_id;
  END IF;
  SELECT count(*),
         coalesce(sum(amount_kobo) FILTER (WHERE direction = 'debit'), 0),
         coalesce(sum(amount_kobo) FILTER (WHERE direction = 'credit'), 0)
    INTO line_count, debits, credits
    FROM ledger_lines
   WHERE journal_entry_id = entry_id;
  IF line_count < 2 OR debits <> credits THEN
    RAISE EXCEPTION 'journal entry % is unbalanced: % lines, debits %, credits %', entry_id, line_count, debits, credits
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$$`);
    await queryRunner.query(
      `CREATE CONSTRAINT TRIGGER "trg_journal_entries_balanced" AFTER INSERT ON "journal_entries" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "ledger_assert_entry_balanced"()`,
    );
    await queryRunner.query(
      `CREATE CONSTRAINT TRIGGER "trg_ledger_lines_balanced" AFTER INSERT ON "ledger_lines" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "ledger_assert_entry_balanced"()`,
    );

    await queryRunner.query(`CREATE FUNCTION "ledger_reject_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: post a reversing entry instead', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END
$$`);
    for (const table of ['journal_entries', 'ledger_lines']) {
      await queryRunner.query(
        `CREATE TRIGGER "trg_${table}_append_only" BEFORE UPDATE OR DELETE ON "${table}" FOR EACH ROW EXECUTE FUNCTION "ledger_reject_change"()`,
      );
      await queryRunner.query(
        `CREATE TRIGGER "trg_${table}_no_truncate" BEFORE TRUNCATE ON "${table}" FOR EACH STATEMENT EXECUTE FUNCTION "ledger_reject_change"()`,
      );
    }

    await queryRunner.query(
      `INSERT INTO "ledger_accounts" ("type", "code", "normal_balance") VALUES ('system', 'seed_funding', 'debit')`,
    );
    // Wallets claimed before the ledger existed get their account now.
    await queryRunner.query(
      `INSERT INTO "ledger_accounts" ("type", "wallet_id", "normal_balance", "currency") SELECT 'wallet', "id", 'credit', "currency" FROM "wallets"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['journal_entries', 'ledger_lines']) {
      await queryRunner.query(
        `DROP TRIGGER "trg_${table}_no_truncate" ON "${table}"`,
      );
      await queryRunner.query(
        `DROP TRIGGER "trg_${table}_append_only" ON "${table}"`,
      );
    }
    await queryRunner.query(`DROP FUNCTION "ledger_reject_change"()`);
    await queryRunner.query(
      `DROP TRIGGER "trg_ledger_lines_balanced" ON "ledger_lines"`,
    );
    await queryRunner.query(
      `DROP TRIGGER "trg_journal_entries_balanced" ON "journal_entries"`,
    );
    await queryRunner.query(`DROP FUNCTION "ledger_assert_entry_balanced"()`);
    await queryRunner.query(
      `ALTER TABLE "ledger_lines" DROP CONSTRAINT "FK_993e8648e80761d22f5816c9d13"`,
    );
    await queryRunner.query(
      `ALTER TABLE "ledger_lines" DROP CONSTRAINT "FK_12fc9c7853afc25ab9b0da3d544"`,
    );
    await queryRunner.query(
      `ALTER TABLE "ledger_accounts" DROP CONSTRAINT "FK_ecf3ac4f4d79f99aa40af4fab29"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ledger_lines_ledger_account_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ledger_lines_journal_entry_id"`,
    );
    await queryRunner.query(`DROP TABLE "ledger_lines"`);
    await queryRunner.query(`DROP INDEX "public"."UQ_ledger_accounts_code"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_ledger_accounts_wallet_id"`,
    );
    await queryRunner.query(`DROP TABLE "ledger_accounts"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_journal_entries_reference"`,
    );
    await queryRunner.query(`DROP TABLE "journal_entries"`);
  }
}
