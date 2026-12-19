import { Router, type IRouter } from "express";
import healthRouter from "./health";
import eloRouter from "./elo";
import storageRouter from "./storage";

const router: IRouter = Router();

router.use(healthRouter);
router.use(eloRouter);
router.use(storageRouter);

export default router;
