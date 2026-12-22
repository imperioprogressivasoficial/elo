import { Router, type IRouter } from "express";
import healthRouter from "./health";
import eloRouter from "./elo";
import storageRouter from "./storage";
import casaRouter, { caregiverGuard } from "./casa";
import lojaRouter from "./loja";
import cartaoDocsRouter from "./cartao-docs";
import parceirosRouter from "./parceiros";
import achadosRouter from "./achados";
import chamadaRouter from "./chamada";
import ocorrenciasRouter from "./ocorrencias";
import faltasRouter from "./faltas";

const router: IRouter = Router();

router.use(healthRouter);
router.use(caregiverGuard);
router.use(eloRouter);
router.use(casaRouter);
router.use(lojaRouter);
router.use(cartaoDocsRouter);
router.use(parceirosRouter);
router.use(achadosRouter);
router.use(chamadaRouter);
router.use(ocorrenciasRouter);
router.use(faltasRouter);
router.use(storageRouter);

export default router;
