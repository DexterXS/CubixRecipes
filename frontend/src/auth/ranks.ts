import type { UserRole } from '../types';
export const ranks: Record<UserRole,string> = {
  default:'Игрок',helper:'Хелпер',junior_moderator:'Мл. модератор',moderator:'Модератор',
  senior_moderator:'Ст. модератор',junior_admin:'Мл. админ',admin:'Админ',senior_admin:'Ст. админ',
  deputy_manager:'Ст. админ · Зам. управляющего',manager:'Ст. админ · Управляющий'
};
export type RankPolicy = {revision:number;roles:Record<UserRole,string[]>;ranks:Record<UserRole,string>;tabs:Record<string,string>;groups:Record<string,Record<string,string>>};
