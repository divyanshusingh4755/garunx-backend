import CartService from "../services/cart.service.js";
import { BACKGROUND_JOBS as J } from "../background/job-definitions.js";
import { startManagedSchedule } from "../background/scheduler.js";
export const startCartCronJobs = () => startManagedSchedule("cart-processing", "* * * * *", [
    [J.cartExpiry, () => CartService.expirePendingCheckouts()],
]);
//# sourceMappingURL=cart.cron.js.map