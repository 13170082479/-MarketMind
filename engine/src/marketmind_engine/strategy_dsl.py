from dataclasses import dataclass


@dataclass(slots=True)
class StrategyRule:
    name: str
    expression: str


def validate_rule_expression(expression: str) -> bool:
    return bool(expression and expression.strip())

