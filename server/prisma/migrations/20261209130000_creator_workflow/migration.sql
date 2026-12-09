-- Preserve existing staff memberships while retiring the Reviewer role.
INSERT INTO roles (name, description)
VALUES ('CREATOR', 'Processes in-progress orders and records completed bank accounts')
ON DUPLICATE KEY UPDATE description = 'Processes in-progress orders and records completed bank accounts';

INSERT IGNORE INTO user_roles (userId, roleId, assignedAt)
SELECT membership.userId, creator.id, membership.assignedAt
FROM user_roles AS membership
JOIN roles AS legacy ON legacy.id = membership.roleId AND legacy.name = 'REVIEWER'
JOIN roles AS creator ON creator.name = 'CREATOR';

DELETE FROM roles WHERE name = 'REVIEWER';

-- Staff orders and their bank accounts can exist without a portal account.
ALTER TABLE orders DROP FOREIGN KEY orders_customerId_fkey;
ALTER TABLE orders
    MODIFY customerId INTEGER NULL,
    MODIFY bankEmail VARCHAR(191) NULL,
    MODIFY recoveryPhone VARCHAR(32) NULL,
    ADD COLUMN credentialsSetAt DATETIME(3) NULL;
ALTER TABLE orders ADD CONSTRAINT orders_customerId_fkey
    FOREIGN KEY (customerId) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE bank_accounts DROP FOREIGN KEY bank_accounts_ownerId_fkey;
ALTER TABLE bank_accounts MODIFY ownerId INTEGER NULL;
ALTER TABLE bank_accounts ADD CONSTRAINT bank_accounts_ownerId_fkey
    FOREIGN KEY (ownerId) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE documents MODIFY type ENUM('DL_FRONT', 'DL_BACK', 'SSN_COPY') NOT NULL;
