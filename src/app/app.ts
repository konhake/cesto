import { Component, effect, inject, untracked } from '@angular/core';
import { AlertController, IonApp, IonRouterOutlet, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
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

@Component({
  selector: 'app-root',
  imports: [IonApp, IonRouterOutlet],
  template: `<ion-app><ion-router-outlet /></ion-app>`,
})
export class App {
  constructor() {
    addIcons({
      calendarOutline, ticketOutline, contrastOutline, archiveOutline, fileTrayFullOutline, trendingDownOutline, nutritionOutline, restaurantOutline, fishOutline, pizzaOutline, eggOutline, cafeOutline, wineOutline, snowOutline, sparklesOutline, pricetagsOutline, chevronBackOutline, arrowBackOutline,
      addOutline, alertCircleOutline, arrowUndoOutline, basketOutline, cardOutline, checkmarkCircle, checkmarkOutline,
      chevronForwardOutline, closeOutline, cloudDownloadOutline, cloudOfflineOutline, createOutline, documentTextOutline,
      ellipsisVertical, gitCompareOutline, informationCircleOutline, listOutline, pricetagOutline, refreshOutline, removeOutline,
      searchOutline, shareOutline, storefrontOutline, swapHorizontalOutline, timeOutline, trashOutline, warningOutline,
      copyOutline, helpCircleOutline, keyOutline, logoGoogle, peopleOutline, personAddOutline, personCircleOutline, walletOutline,
    });
    inject(SettingsService); // aplica o tema
    void inject(DataService).load();

    const lists = inject(ListsService);
    const family = inject(FamilyService);
    const auth = inject(AuthService);
    const toast = inject(ToastController);
    const alert = inject(AlertController);
    const say = (message: string, color?: string, duration = 3000) =>
      void toast.create({ message, duration, color, position: 'top' }).then((t) => t.present());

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
