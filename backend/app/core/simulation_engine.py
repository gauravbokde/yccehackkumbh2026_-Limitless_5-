import math
from typing import Any

from app.models.responses import TopicAnalysis
from app.models.session import SimulationState, utc_now


class SimulationEngine:
    """Module C: Deterministic validation, range checking, state persistence, and reference math."""

    def initialize_state(self, analysis: TopicAnalysis, initial_state: dict[str, Any]) -> SimulationState:
        bounds: dict[str, dict[str, float]] = {}
        params = dict(initial_state or {})
        for var in analysis.important_variables:
            if var.min is not None and var.max is not None:
                bounds[var.name] = {"min": float(var.min), "max": float(var.max)}
            if var.name not in params and var.default is not None:
                params[var.name] = var.default

        computed = self.compute_deterministic_outputs(params)
        return SimulationState(
            parameters=params,
            computed_outputs=computed,
            parameter_bounds=bounds,
            updated_at=utc_now(),
        )

    def apply_update(
        self,
        state: SimulationState,
        incoming_parameters: dict[str, Any],
    ) -> tuple[SimulationState, list[str]]:
        """Validate numeric ranges, merge updates without losing other parameters, and recompute outputs."""
        warnings: list[str] = []
        merged = dict(state.parameters)

        for key, value in incoming_parameters.items():
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                num = float(value)
                if math.isnan(num) or math.isinf(num):
                    warnings.append(f"Rejected non-finite numeric value for '{key}'.")
                    continue
                bounds = state.parameter_bounds.get(key)
                if bounds:
                    lo, hi = bounds["min"], bounds["max"]
                    if num < lo or num > hi:
                        clamped = max(lo, min(hi, num))
                        warnings.append(
                            f"Parameter '{key}' value {num} out of bounds [{lo}, {hi}]; clamped to {clamped}."
                        )
                        num = clamped
                merged[key] = num
            else:
                merged[key] = value

        computed = self.compute_deterministic_outputs(merged)
        updated = SimulationState(
            parameters=merged,
            computed_outputs=computed,
            parameter_bounds=state.parameter_bounds,
            updated_at=utc_now(),
        )
        return updated, warnings

    def compute_deterministic_outputs(self, params: dict[str, Any]) -> dict[str, Any]:
        """Deterministic mathematical calculations decoupled from AI narration."""
        outputs: dict[str, Any] = {}

        lowered = {str(k).lower(): v for k, v in params.items()}

        # PID controller discrete step simulation (second-order plant)
        if {"kp", "ki", "kd"}.issubset(lowered.keys()):
            try:
                kp = float(lowered["kp"])
                ki = float(lowered["ki"])
                kd = float(lowered["kd"])
                outputs["pid"] = self._simulate_pid_step(kp, ki, kd)
            except (TypeError, ValueError):
                pass

        # Ohm's law: V, R -> I, P
        v_key = next((k for k in ("voltage", "voltage_v", "v") if k in lowered), None)
        r_key = next((k for k in ("resistance", "resistance_ohm", "r") if k in lowered), None)
        if v_key and r_key:
            try:
                v = float(lowered[v_key])
                r = float(lowered[r_key])
                if r > 0:
                    current = v / r
                    outputs["ohms_law"] = {
                        "current_a": round(current, 4),
                        "power_w": round(v * current, 4),
                    }
            except (TypeError, ValueError):
                pass

        # Inclined plane physics: theta/angle + mu (coefficient of friction)
        a_key = next((k for k in ("angle", "launch_angle", "theta") if k in lowered), None)
        mu_key = next((k for k in ("mu", "friction", "friction_coeff") if k in lowered), None)
        if a_key and mu_key:
            try:
                theta_deg = float(lowered[a_key])
                theta = math.radians(theta_deg)
                mu = float(lowered[mu_key])
                m = float(lowered.get("mass", lowered.get("m", 10.0)))
                g = float(lowered.get("g", lowered.get("gravity", 9.81)))
                f_parallel = m * g * math.sin(theta)
                normal = m * g * math.cos(theta)
                f_friction = min(mu * normal, f_parallel)
                net_accel = max(0.0, g * (math.sin(theta) - mu * math.cos(theta)))
                outputs["inclined_plane"] = {
                    "angle_deg": round(theta_deg, 2),
                    "parallel_force_n": round(f_parallel, 3),
                    "normal_force_n": round(normal, 3),
                    "friction_force_n": round(f_friction, 3),
                    "net_accel_ms2": round(net_accel, 3),
                }
            except (TypeError, ValueError):
                pass

        # Projectile motion: angle (deg) and initial launch speed (only when not an inclined plane)
        vel_key = next((k for k in ("velocity", "v0", "initial_velocity", "speed") if k in lowered), None)
        if a_key and vel_key and not mu_key:
            try:
                theta = math.radians(float(lowered[a_key]))
                v0 = float(lowered[vel_key])
                g = 9.81
                t_flight = max(0.0, 2.0 * v0 * math.sin(theta) / g)
                max_h = max(0.0, (v0 * math.sin(theta)) ** 2 / (2.0 * g))
                rng = max(0.0, (v0 ** 2) * math.sin(2.0 * theta) / g)
                outputs["projectile"] = {
                    "range_m": round(rng, 3),
                    "max_height_m": round(max_h, 3),
                    "flight_time_s": round(t_flight, 3),
                }
            except (TypeError, ValueError):
                pass

        # Binary search worst-case steps
        n_key = next((k for k in ("array_size", "n", "length") if k in lowered), None)
        if n_key:
            try:
                n_val = int(float(lowered[n_key]))
                if n_val >= 1:
                    outputs["binary_search_max_comparisons"] = math.ceil(math.log2(n_val)) + 1
            except (TypeError, ValueError):
                pass

        return outputs

    @staticmethod
    def _simulate_pid_step(kp: float, ki: float, kd: float, dt: float = 0.05, steps: int = 80) -> dict[str, Any]:
        """Simulate a unit-step response on a damped second-order plant and measure overshoot & settling."""
        y = 0.0
        v = 0.0
        integral = 0.0
        prev_error = 1.0
        setpoint = 1.0
        peak = 0.0
        curve: list[dict[str, float]] = []

        for step in range(steps):
            error = setpoint - y
            integral = max(-10.0, min(10.0, integral + error * dt))
            derivative = (error - prev_error) / dt
            u = kp * error + ki * integral + kd * derivative

            # Plant: y'' + 1.2*y' + 1.0*y = u
            accel = u - 1.2 * v - 1.0 * y
            v += accel * dt
            y += v * dt
            prev_error = error
            peak = max(peak, y)
            if step % 4 == 0:
                curve.append({"t": round(step * dt, 2), "y": round(y, 4)})

        overshoot_pct = max(0.0, (peak - setpoint) * 100.0)
        steady_state_error = abs(setpoint - y)
        return {
            "setpoint": setpoint,
            "final_output": round(y, 4),
            "peak_output": round(peak, 4),
            "overshoot_pct": round(overshoot_pct, 2),
            "steady_state_error": round(steady_state_error, 4),
            "sample_curve": curve,
        }


simulation_engine = SimulationEngine()
