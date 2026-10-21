import {sqliteTable,text,integer,blob,primaryKey} from 'drizzle-orm/sqlite-core';
export const profiles=sqliteTable('gym_profiles',{uid:text('uid').primaryKey(),revision:integer('revision').notNull(),wid:text('wid').notNull()});
export const chunks=sqliteTable('gym_chunks',{uid:text('uid').notNull(),part:integer('part').notNull(),data:blob('data',{mode:'buffer'}).notNull()},t=>[primaryKey({columns:[t.uid,t.part]})]);
export const guards=sqliteTable('gym_write_guards',{uid:text('uid').primaryKey(),expected:integer('expected').notNull()});
