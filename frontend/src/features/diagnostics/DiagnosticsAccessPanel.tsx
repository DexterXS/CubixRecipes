import { useState,useEffect } from 'react';
import { TechnicalSubnav } from './TechnicalSubnav';
import {RankPolicyPanel} from '../../auth/RankPolicyPanel';
import { AdmissionPolicyPanel } from '../../auth/AdmissionPolicyPanel';
import type { ReactNode } from 'react';

type DiagnosticsAccessPanelProps = {
  usersContent: ReactNode;
  whitelistContent: ReactNode;
  isOwner?: boolean;
  onManualRefresh?: () => Promise<void> | void;
  navRequest?:{view?:string;revision:number};
};

export function DiagnosticsAccessPanel({
  usersContent,
  whitelistContent,isOwner=false,onManualRefresh,navRequest
}: DiagnosticsAccessPanelProps) {
  const [active,setActive]=useState<"users"|"whitelist"|"roles">("users");
  useEffect(()=>{if(navRequest?.view&&['users','whitelist','roles'].includes(navRequest.view))setActive(navRequest.view as "users"|"whitelist"|"roles");},[navRequest?.revision]);
  return (
    <div className="debug-section-grid ac-access-shell">
      <TechnicalSubnav label="Разделы управления доступом" items={[{id:"users",label:"Аккаунты и доступ"},{id:"roles",label:"Права ролей"},{id:"whitelist",label:"Допуск"}]} active={active} onSelect={setActive}/>
      <section className="settings-section" data-tech-active={active==="users"}>
        <div className="settings-section-title">
          <h3>Аккаунты и доступ</h3>
          <span>Просмотр аккаунтов, подтверждение ников и индивидуальные права на серверах.</span>
        </div>
        {usersContent}
      </section>
      <section className="settings-section" data-tech-active={active==="whitelist"}>
        <div className="settings-section-title">
          <h3>Допуск на сайт</h3>
          <span>Источник допуска после входа через Google.</span>
        </div>
        <AdmissionPolicyPanel isOwner={isOwner} manualContent={whitelistContent} onManualRefresh={onManualRefresh} />
      </section>
      <section className="settings-section" data-tech-active={active==="roles"}>
        <div className="settings-section-title">
          <h3>Доступ по ролям</h3>
          <span>Настройка каждого звания: видимость и действия.</span>
        </div>
        <RankPolicyPanel/>
      </section>
    </div>
  );
}
