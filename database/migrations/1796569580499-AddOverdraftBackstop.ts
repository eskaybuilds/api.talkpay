import { MigrationInterface, QueryRunner } from 'typeorm';

// The backstop from the locking ADR: whatever code path posts it, no commit may leave a wallet below zero.
// The service already locks and checks; this only turns a bug into a failed commit instead of lost money.
export class AddOverdraftBackstop1796569580499 implements MigrationInterface {
  name = 'AddOverdraftBackstop1796569580499';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Locking the wallet first makes the check race-safe on its own: a second unlocked writer waits here,
    // and its sum (a fresh snapshot under READ COMMITTED) then includes the first one's committed lines.
    await queryRunner.query(`CREATE FUNCTION "ledger_assert_wallet_not_overdrawn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  account_wallet_id uuid;
  balance numeric;
BEGIN
  SELECT wallet_id INTO account_wallet_id
    FROM ledger_accounts
   WHERE id = NEW.ledger_account_id AND type = 'wallet';
  IF account_wallet_id IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM 1 FROM wallets WHERE id = account_wallet_id FOR UPDATE;
  SELECT coalesce(sum(CASE WHEN direction = 'credit' THEN amount_kobo ELSE -amount_kobo END), 0)
    INTO balance
    FROM ledger_lines
   WHERE ledger_account_id = NEW.ledger_account_id;
  IF balance < 0 THEN
    RAISE EXCEPTION 'wallet % would be overdrawn: balance % kobo', account_wallet_id, balance
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END
$$`);
    await queryRunner.query(
      `CREATE CONSTRAINT TRIGGER "trg_ledger_lines_no_overdraft" AFTER INSERT ON "ledger_lines" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.direction = 'debit') EXECUTE FUNCTION "ledger_assert_wallet_not_overdrawn"()`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER "trg_ledger_lines_no_overdraft" ON "ledger_lines"`,
    );
    await queryRunner.query(
      `DROP FUNCTION "ledger_assert_wallet_not_overdrawn"()`,
    );
  }
}
