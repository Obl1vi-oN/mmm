import * as SQLite from 'expo-sqlite';

export const db = SQLite.openDatabaseSync('messenger.db');

const columnExists = async (table: string, column: string): Promise<boolean> => {
    const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    return columns.some((col) => col.name === column);
};

export const initDatabase = async () => {
    await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    -- Таблица чатов (Зеркало Laravel + last_message для UI)
    CREATE TABLE IF NOT EXISTS chats (
      id INTEGER PRIMARY KEY NOT NULL,
      name TEXT,
      is_group INTEGER DEFAULT 0,
      avatar_url TEXT,
      last_message TEXT,
      last_message_at TEXT,
      unread_count INTEGER DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    -- Таблица сообщений (UUID в качестве PRIMARY KEY)
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY NOT NULL, -- UUID, генерируется на телефоне
      chat_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      type TEXT DEFAULT 'text', -- 'text', 'audio', 'video'
      text TEXT,
      media_path TEXT,
      waveform TEXT, -- JSON строка
      is_read INTEGER DEFAULT 0,
      status TEXT DEFAULT 'pending', -- Статус отправки (только для телефона)
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (chat_id) REFERENCES chats (id) ON DELETE CASCADE
    );
  `);

    // Миграции: добавляем колонки, которых может не быть в старых версиях БД
    if (!(await columnExists('chats', 'last_message_at'))) {
        await db.execAsync('ALTER TABLE chats ADD COLUMN last_message_at TEXT;');
    }
    if (!(await columnExists('chats', 'unread_count'))) {
        await db.execAsync('ALTER TABLE chats ADD COLUMN unread_count INTEGER DEFAULT 0;');
    }
};
