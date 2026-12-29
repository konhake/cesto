import { Component, afterNextRender, effect, inject, untracked } from '@angular/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { AlertController, IonApp, IonRouterOutlet } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  mailOutline,
  checkmarkCircleOutline,
  addOutline,
  alertCircleOutline,
  arrowUndoOutline,
  basketOutline,
  cardOutline,
  checkmarkCircle,
  checkmarkOutline,
  chevronForwardOutline,
  copyOutline,
  helpCircleOutline,
  keyOutline,
  logoGoogle,
  peopleOutline,
  personAddOutline,
  personCircleOutline,
  walletOutline,
  closeOutline,
  cloudDownloadOutline,
  cloudOfflineOutline,
  createOutline,
  documentTextOutline,
  ellipsisVertical,
  gitCompareOutline,
  informationCircleOutline,
  listOutline,
  pricetagOutline,
  refreshOutline,
  removeOutline,
  searchOutline,
  shareOutline,
  storefrontOutline,
  swapHorizontalOutline,
  timeOutline,
  trashOutline,
  warningOutline,
  archiveOutline,
  calendarOutline,
  chevronDownOutline,
  helpOutline,
  carOutline,
  locateOutline,
  locationOutline,
  mapOutline,
  navigateOutline,
  contrastOutline,
  ticketOutline,
  fileTrayFullOutline,
  trendingDownOutline,
  nutritionOutline,
  restaurantOutline,
  fishOutline,
  pizzaOutline,
  eggOutline,
  cafeOutline,
  wineOutline,
  snowOutline,
  sparklesOutline,
  pricetagsOutline,
  chevronBackOutline,
  arrowBackOutline,
} from 'ionicons/icons';
import { AuthService } from './core/auth.service';
import { DataService } from './core/data.service';
import { FamilyService } from './core/family.service';
import { ListsService, readLocalLists } from './core/lists.service';
import { SettingsService } from './core/settings.service';
import { ToastService } from './core/toast.service';
import { ToastHostComponent } from './ui/toast-host.component';
import { UpdateSheetComponent } from './ui/update-sheet.component';
import { UpdateService } from './core/update.service';

@Component({
  selector: 'app-root',
  imports: [IonApp, IonRouterOutlet, ToastHostComponent, UpdateSheetComponent],
  template: `<ion-app><ion-router-outlet /></ion-app><app-update-sheet /><app-toast-host />`,
})
export class App {
  constructor() {
    addIcons({
      carOutline, locateOutline, locationOutline, mapOutline, navigateOutline,
      chevronDownOutline, helpOutline, calendarOutline, ticketOutline, contrastOutline, archiveOutline, fileTrayFullOutline, trendingDownOutline, nutritionOutline, restaurantOutline, fishOutline, pizzaOutline, eggOutline, cafeOutline, wineOutline, snowOutline, sparklesOutline, pricetagsOutline, chevronBackOutline, arrowBackOutline,
      addOutline, alertCircleOutline, arrowUndoOutline, basketOutline, cardOutline, checkmarkCircle, checkmarkOutline,
      chevronForwardOutline, closeOutline, cloudDownloadOutline, cloudOfflineOutline, createOutline, documentTextOutline,
      ellipsisVertical, gitCompareOutline, informationCircleOutline, listOutline, pricetagOutline, refreshOutline, removeOutline,
      searchOutline, shareOutline, storefrontOutline, swapHorizontalOutline, timeOutline, trashOutline, warningOutline,
      copyOutline, helpCircleOutline, keyOutline, logoGoogle, peopleOutline, personAddOutline, personCircleOutline, walletOutline,
      mailOutline, checkmarkCircleOutline,
    });
    inject(SettingsService); // aplica o tema
    const data = inject(DataService);
    void data.load();
    // aviso de nova versão (APK: Releases do GitHub, no máximo a cada 6 h; web: service worker)
    void inject(UpdateService).start();

    const lists = inject(ListsService);
    const family = inject(FamilyService);
    const auth = inject(AuthService);
    const toast = inject(ToastService);
    const alert = inject(AlertController);
    const say = (message: string, color?: 'danger' | 'warning', duration?: number) =>
      color === 'danger' ? toast.error(message, duration) : color === 'warning' ? toast.warn(message, duration) : toast.info(message, duration);

    // ---- arranque: o ecrã de loading (index.html) sai quando há sessão resolvida + índice das ofertas ----
    // o splash nativo sai logo que a app está pintada (o loading web, com a mesma cor, fica por baixo)
    afterNextRender(() => void SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => undefined));
    const w = window as Window & { cestoPronto?: () => void; cestoProgresso?: (p: number) => void; cestoArranqueExpirou?: boolean };
    // progresso real para o cesto do loading: app a correr, sessão resolvida, ofertas carregadas
    w.cestoProgresso?.(0.4);
    let ready = false;
    effect(() => {
      const st = data.state();
      const dataDone = st === 'ready' || st === 'error';
      untracked(() => w.cestoProgresso?.(0.4 + (auth.ready() ? 0.2 : 0) + (dataDone ? 0.2 : 0)));
      if (auth.ready() && dataDone && !ready) ((ready = true), untracked(() => w.cestoPronto?.()));
    });
    // O arranque nunca fica à espera da sessão (Auth/Firestore) nem dos folhetos (rede):
    // 3 s depois de a app correr, o loading sai e o resto aparece quando chegar (skeletons + aviso discreto).
    const late = () => {
      if (!auth.ready() || data.state() === 'loading') say('Ainda a carregar os folhetos. Aparecem quando chegarem.', undefined, 4000);
      else if (data.state() === 'error') say('Não deu para carregar os folhetos. Mostramos o que houver.', 'warning', 4500);
    };
    setTimeout(() => {
      if (ready) return;
      ready = true;
      w.cestoPronto?.();
      late();
    }, 3000);

    // erros de gravação: nunca em silêncio
    effect(() => {
      const e = lists.error();
      if (e) untracked(() => say(e.text, 'danger', 4500));
    });
    // o que a família fez ("Ana marcou Leite")
    effect(() => {
      const ev = lists.event();
      if (ev) untracked(() => say(ev.text, undefined, 2500));
    });
    effect(() => {
      const n = family.notice();
      if (n) untracked(() => {
        say(n, 'warning', 5000);
        family.notice.set(null);
      });
    });

    // primeiro login: oferecer passar as listas guardadas neste dispositivo para a conta
    effect(() => {
      const uid = auth.uid();
      if (!uid || !lists.loaded()) return;
      untracked(() => {
        const key = `cesto.importado.${uid}`;
        const local = readLocalLists();
        const withItems = local?.lists.filter((l) => l.items.length > 0) ?? [];
        if (localStorage.getItem(key) || withItems.length === 0) return;
        localStorage.setItem(key, 'perguntado');
        void alert
          .create({
            header: 'Importar as tuas listas?',
            message: `Este dispositivo tem ${withItems.length} ${withItems.length === 1 ? 'lista' : 'listas'} de antes da conta (${withItems.map((l) => l.name).join(', ')}). Queres passá-las para a tua conta? Ficam também aqui, não se apaga nada.`,
            buttons: [
              { text: 'Agora não', role: 'cancel' },
              {
                text: 'Importar',
                handler: () => {
                  lists.importLocalToAccount().then(
                    (n) => {
                      localStorage.setItem(key, 'feito');
                      say(`${n} ${n === 1 ? 'lista importada' : 'listas importadas'}.`);
                    },
                    () => say('Não foi possível importar. Tenta outra vez em Conta.', 'danger'),
                  );
                },
              },
            ],
          })
          .then((a) => a.present());
      });
    });
  }
}
