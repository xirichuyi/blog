use sqlx::{
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous},
    Pool, Sqlite, Transaction,
};
use std::str::FromStr;
use std::sync::Arc;
use std::time::Duration;

pub mod repositories;

pub type DatabasePool = Pool<Sqlite>;

const MAX_CONNECTIONS: u32 = 4;

/// Begins a transaction that will write. It takes SQLite's write lock at once
/// (BEGIN IMMEDIATE), so a second writer waits its turn for the busy timeout.
/// A deferred transaction that reads first and writes later fails instead
/// with "database is locked" when another connection wrote in between.
pub async fn begin_write(pool: &DatabasePool) -> Result<Transaction<'static, Sqlite>, sqlx::Error> {
    pool.begin_with("BEGIN IMMEDIATE").await
}

#[derive(Debug, Clone)]
pub struct Database {
    pub pool: Arc<DatabasePool>,
}

impl Database {
    pub async fn new(database_url: &str) -> Result<Self, sqlx::Error> {
        let options = SqliteConnectOptions::from_str(database_url)?
            .create_if_missing(true)
            .foreign_keys(true)
            .journal_mode(SqliteJournalMode::Wal)
            .synchronous(SqliteSynchronous::Full)
            .busy_timeout(Duration::from_secs(5));
        // Readers no longer wait behind one connection: the bundled SQLite
        // (3.51.3 or later, see Cargo.toml) has the WAL-reset race fix. Writers
        // still take turns, inside SQLite, waiting up to the busy timeout.
        let pool = SqlitePoolOptions::new()
            .max_connections(MAX_CONNECTIONS)
            .connect_with(options)
            .await?;

        Ok(Database {
            pool: Arc::new(pool),
        })
    }

    pub async fn migrate(&self) -> Result<(), sqlx::Error> {
        sqlx::migrate!("./migrations").run(&*self.pool).await?;
        Ok(())
    }

    pub fn pool(&self) -> &DatabasePool {
        &self.pool
    }
}
