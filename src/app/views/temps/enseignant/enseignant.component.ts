import { Component, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';

import { EnseignantService } from '../../../service/enseignant.service';
import { AnneeuvService } from '../../../service/anneeuv.service';
import { EmploidutempsService } from '../../../service/emploidutemps.service';
import { PointageService } from '../../../service/pointage.service';

import { Enseignant } from '../../../model/enseignant';
import { Anneeuv } from '../../../model/anneeuv';
import { Emploidutemps } from '../../../model/emploidutemps';
import { Pointage, PointageWritePayload } from '../../../model/pointage';
import { forkJoin } from 'rxjs';
import Swal from 'sweetalert2';

type EmploiPresence = Emploidutemps & {
  present: boolean;
  nbreheure: number;
  presenceDate: string;
};

@Component({
  selector: 'app-enseignant',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './enseignant.component.html',
  styleUrls: ['./enseignant.component.scss']
})
export class EnseignantComponent implements OnInit {

  emploiForm!: FormGroup;

  jours: string[] = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  enseignants: Enseignant[] = [];
  annees: Anneeuv[] = [];

  emploisTable: EmploiPresence[] = [];
  pagedEmplois: EmploiPresence[] = [];

  loading = false;
  savingPresence = false;
  idEcole!: number;
  selectedDate: Date = new Date();

  page = 1;
  pageSize = 10;
  totalPages = 1;

  constructor(
    private fb: FormBuilder,
    private enseignantService: EnseignantService,
    private anneeService: AnneeuvService,
    private emploiService: EmploidutempsService,
    private pointageService: PointageService
  ) { }

  ngOnInit(): void {
    this.getEcoleFromUser();
    this.initForm();
    this.loadEnseignantsParEcole();
    this.loadAnnees();
    this.loadPresenceCache();
  }

  // ---------------- Récupération école ----------------
  getEcoleFromUser(): void {
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    this.idEcole =
      user?.parametre?.ecole?.idEcole ||
      user?.administrateur?.ecole?.idEcole;
    if (!this.idEcole) console.error('ID école introuvable', user);
  }

  // ---------------- Formulaire ----------------
  initForm(): void {
    this.emploiForm = this.fb.group({
      jour: [null, Validators.required],
      professeur: [null, Validators.required],
      anneeuv: [null, Validators.required]
    });
  }

  loadEnseignantsParEcole(): void {
    if (!this.idEcole) return;
    this.enseignantService.getEnseignantEcole(this.idEcole).subscribe({
      next: data => this.enseignants = data,
      error: err => console.error(err)
    });
  }

  loadAnnees(): void {
    this.anneeService.getAll().subscribe({
      next: data => this.annees = data.filter(a => !estAnneeEmploiBloquee(a)),
      error: err => console.error(err)
    });
  }

  // ---------------- Affichage et filtrage ----------------
  onSubmit(): void {
    if (this.emploiForm.invalid) {
      this.emploiForm.markAllAsTouched();
      return;
    }

    const { jour, professeur, anneeuv } = this.emploiForm.value;
    this.loading = true;
    this.selectedDate = this.getDateOfWeek(jour);

    this.emploiService.parEnseigant(jour, professeur, anneeuv, this.idEcole).subscribe({
      next: data => {
        this.emploisTable = data
          .filter(e =>
            e.jour?.toLowerCase() === (jour || '').toLowerCase() &&
            Number(e.professeur?.id) === Number(professeur) &&
            Number(e.anneeuv?.id) === Number(anneeuv) &&
            Number(e.ecole?.idEcole) === Number(this.idEcole)
          )
          .map(e => {
            const cache = this.getCachedPresence(e.id);
            return {
              ...e,
              present: cache ?? false,
              nbreheure: this.calculHeures(e.heuredebut, e.heurefin),
              presenceDate: this.formatDateForInput(this.selectedDate)
            };
          });

        this.emploisTable.forEach(emploi => {
          emploi.present = this.getCachedPresence(emploi.id, emploi.presenceDate) ?? emploi.present;
        });
        this.loadPresenceCache();
        this.page = 1;
        this.totalPages = Math.ceil(this.emploisTable.length / this.pageSize);
        this.updatePage();
        this.loading = false;
      },
      error: err => {
        console.error(err);
        this.loading = false;
      }
    });
  }

  // ---------------- Calcul heures ----------------
  calculHeures(debut: string, fin: string): number {
    if (!debut || !fin) return 0;
    const [h1, m1] = debut.split(':').map(Number);
    const [h2, m2] = fin.split(':').map(Number);
    let minutes = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (minutes < 0) minutes = 0;
    return Math.round((minutes / 60) * 100) / 100;
  }

  getDateOfWeek(dayName: string): Date {
    const dayIndex = this.jours.indexOf(dayName);
    const today = new Date();
    const diff = dayIndex - today.getDay() + 1;
    const targetDate = new Date(today);
    targetDate.setDate(today.getDate() + diff);
    return targetDate;
  }

  // ---------------- Pagination ----------------
  updatePage(): void {
    const start = (this.page - 1) * this.pageSize;
    this.pagedEmplois = this.emploisTable.slice(start, start + this.pageSize);
  }
  nextPage(): void { if (this.page < this.totalPages) { this.page++; this.updatePage(); } }
  prevPage(): void { if (this.page > 1) { this.page--; this.updatePage(); } }

  // ---------------- Gestion des présences ----------------
  togglePresence(row: EmploiPresence): void {
    row.present = !row.present;
    if (row.id != null && this.isValidDateInput(row.presenceDate)) {
      this.savePresenceCache(row.id, row.present, row.presenceDate);
    }
  }

  updatePresenceDate(row: EmploiPresence, event: Event): void {
    const date = (event.target as HTMLInputElement).value;
    row.presenceDate = date;
    row.present = this.isValidDateInput(date)
      ? this.getCachedPresence(row.id, date) ?? false
      : false;
  }

  savePresence(): void {
    if (this.savingPresence) return;

    const presentes = this.emploisTable.filter(e => e.present && e.id != null);
    if (!presentes.length) {
      Swal.fire('Aucune présence', 'Cochez au moins un enseignant à enregistrer.', 'warning');
      return;
    }

    if (presentes.some(emploi => !this.isValidDateInput(emploi.presenceDate))) {
      Swal.fire('Date invalide', 'Veuillez choisir une date valide pour chaque présence sélectionnée.', 'warning');
      return;
    }

    const emploisInvalides = presentes.filter(emploi =>
      !Number(emploi.id) || !Number(emploi.professeur?.id)
    );
    if (emploisInvalides.length) {
      Swal.fire(
        'Emploi incomplet',
        'Un emploi sélectionné ne possède pas d’identifiant valide ou d’enseignant associé. Rechargez la liste après avoir enregistré l’emploi du temps.',
        'error'
      );
      return;
    }

    const professeurId = Number(this.emploiForm?.get('professeur')?.value);
    const dates = presentes.map(emploi => emploi.presenceDate).sort();

    this.savingPresence = true;

    this.pointageService.rechercher({
      enseignantId: professeurId || undefined,
      ecoleId: this.idEcole,
      dateDebut: dates[0],
      dateFin: dates[dates.length - 1]
    }).subscribe({
      next: pointages => {
        const existingKeys = new Set(pointages.map(pointage =>
          `${Number(pointage.emploidutemps?.id)}:${this.normalizeDateValue(pointage.datevalider)}`
        ));
        const dejaEnregistrees = presentes.filter(emploi =>
          existingKeys.has(`${Number(emploi.id)}:${emploi.presenceDate}`)
        );
        const aEnregistrer = presentes.filter(emploi =>
          !existingKeys.has(`${Number(emploi.id)}:${emploi.presenceDate}`)
        );

        if (aEnregistrer.length === 0) {
          presentes.forEach(emploi => {
            if (emploi.id != null) this.savePresenceCache(emploi.id, true, emploi.presenceDate);
          });
          this.savingPresence = false;
          Swal.fire(
            'Présence déjà enregistrée',
            'Impossible d’enregistrer deux fois la présence du même emploi pour la même date.',
            'info'
          );
          return;
        }

        const operations = aEnregistrer.map(emploi => {
          const emploiId = Number(emploi.id);
          const enseignantId = Number(emploi.professeur?.id);

          const pointage: PointageWritePayload = {
            emploidutemps: { id: emploiId },
            enseignant: { id: enseignantId },
            valider: 'OUI',
            datevalider: this.formatDateFromInput(emploi.presenceDate)
          };

          return this.pointageService.create(pointage);
        });

        forkJoin(operations).subscribe({
          next: () => {
            presentes.forEach(emploi => {
              if (emploi.id != null) {
                this.savePresenceCache(emploi.id, true, emploi.presenceDate);
              }
            });
            this.savingPresence = false;
            const dejaMessage = dejaEnregistrees.length
              ? ` ${dejaEnregistrees.length} présence(s) déjà enregistrées n’ont pas été ajoutées une seconde fois.`
              : '';
            Swal.fire('Succès', `${aEnregistrer.length} présence(s) enregistrée(s).${dejaMessage}`, 'success');
          },
          error: err => {
            console.error(err);
            this.savingPresence = false;
            Swal.fire('Erreur d’enregistrement', this.getRequestErrorMessage(err), 'error');
          }
        });
      },
      error: err => {
        console.error(err);
        this.savingPresence = false;
        Swal.fire('Erreur', 'Impossible de charger les pointages existants.', 'error');
      }
    });
  }

  private formatDate(date: Date): string {
    const annee = date.getFullYear();
    const mois = String(date.getMonth() + 1).padStart(2, '0');
    const jour = String(date.getDate()).padStart(2, '0');
    return `${jour}/${mois}/${annee}`;
  }

  private formatDateForInput(date: Date): string {
    const annee = date.getFullYear();
    const mois = String(date.getMonth() + 1).padStart(2, '0');
    const jour = String(date.getDate()).padStart(2, '0');
    return `${annee}-${mois}-${jour}`;
  }

  private formatDateFromInput(value: string): string {
    const [annee, mois, jour] = value.split('-');
    return `${jour}/${mois}/${annee}`;
  }

  private isValidDateInput(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [annee, mois, jour] = value.split('-').map(Number);
    const date = new Date(annee, mois - 1, jour);
    return date.getFullYear() === annee &&
      date.getMonth() === mois - 1 &&
      date.getDate() === jour;
  }

  private normalizeDateValue(value?: string | null): string {
    if (!value) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
      const [jour, mois, annee] = value.split('/');
      return `${annee}-${mois}-${jour}`;
    }
    return value;
  }

  private getRequestErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const responseMessage = typeof error.error === 'string'
        ? error.error
        : error.error?.message;

      return responseMessage
        ? `Le serveur a refusé l’enregistrement : ${responseMessage}`
        : `La requête d’enregistrement a échoué (HTTP ${error.status || 'inconnu'}). Vérifiez la console ou l’onglet Réseau du navigateur.`;
    }

    return 'Une erreur inattendue est survenue. Consultez la console du navigateur pour plus de détails.';
  }

  // ---------------- Persistance simple via localStorage ----------------
  private getPresenceCacheObject(): Record<string, boolean> {
    try {
      return JSON.parse(localStorage.getItem('presenceCache') || '{}') || {};
    } catch {
      return {};
    }
  }

  private buildPresenceCacheKey(id: number, date: string = this.formatDateForInput(this.selectedDate)): string {
    const dayKey = this.formatDateFromInput(date);
    return `${dayKey}:${id}`;
  }

  savePresenceCache(id: number, present: boolean, date?: string): void {
    const cache = this.getPresenceCacheObject();
    cache[this.buildPresenceCacheKey(id, date)] = present;
    localStorage.setItem('presenceCache', JSON.stringify(cache));
  }

  getCachedPresence(id?: number, date: string = this.formatDateForInput(this.selectedDate)): boolean | undefined {
    if (!id) return undefined;
    const cache = this.getPresenceCacheObject();
    return cache[this.buildPresenceCacheKey(id, date)];
  }

  loadPresenceCache(): void {
    const cache = this.getPresenceCacheObject();

    this.emploisTable.forEach(row => {
      if (row.id !== undefined) {
        const key = this.buildPresenceCacheKey(row.id, row.presenceDate);
        if (cache[key] !== undefined) {
          row.present = Boolean(cache[key]);
        }
      }
    });
  }

}
